import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { blockedEitherWay } from "@/lib/server/relationships";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Reposts and quote posts (F.23, migration 022). Only public, non-anonymous,
 * live posts whose author allows reposts, and that aren't marked sensitive
 * (F.32, migration 029), can be reposted or quoted; you
 * can't repost your own post (you can quote it), and nobody can repost
 * across a block. The database checks the same (check_repost, check_quote
 * triggers). The author is notified of reposts and quotes. Shared by the
 * JSON routes (PUT/DELETE /api/posts/:id/repost, POST /api/posts with
 * quoteOf) and the web. Callers apply the rate limit. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NOT_REPOSTABLE = "This post can't be reposted";

type Original = {
  id: string;
  user_id: string;
  visibility: string | null;
  allow_reposts: boolean | null;
  is_sensitive: boolean | null;
  is_draft: boolean | null;
  deleted_at: string | null;
  published_at: string | null;
};

/**
 * The post, read as the caller (so it must be one they can see), if it can
 * be reposted or quoted by them; otherwise why not.
 */
export async function repostableOriginal(
  ctx: WriteContext,
  postId: unknown,
  action: "repost" | "quote",
): Promise<{ ok: true; post: Original } | { ok: false; failure: WriteFailure }> {
  return checkOriginal(ctx.supabase, ctx.userId, postId, action);
}

/**
 * Can this writer still quote this post? The same rules, read with the
 * service role: for the scheduled publishing cron, which has no session
 * (F.31). Only public posts pass, so reading past row-level security shows
 * nothing the writer couldn't see.
 */
export async function quotableForWriter(writerId: string, postId: unknown): Promise<boolean> {
  return (await checkOriginal(createAdminClient(), writerId, postId, "quote")).ok;
}

async function checkOriginal(
  client: WriteContext["supabase"],
  userId: string,
  postId: unknown,
  action: "repost" | "quote",
): Promise<{ ok: true; post: Original } | { ok: false; failure: WriteFailure }> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) {
    return { ok: false, failure: failure("Post not found", 404) };
  }
  const { data } = await client
    .from("fragments")
    .select("id, user_id, visibility, allow_reposts, is_sensitive, is_draft, deleted_at, published_at")
    .eq("id", postId)
    .maybeSingle();
  const post = data as Original | null;
  if (!post || post.is_draft || post.deleted_at || !post.published_at || new Date(post.published_at) > new Date()) {
    return { ok: false, failure: failure("Post not found", 404) };
  }
  const refused = action === "repost" ? NOT_REPOSTABLE : "This post can't be quoted";
  if (
    (post.visibility ?? "public") !== "public" ||
    isAnonymousAuthor(post.user_id) ||
    post.allow_reposts === false ||
    post.is_sensitive === true
  ) {
    return { ok: false, failure: failure(refused, 403) };
  }
  if (action === "repost" && post.user_id === userId) {
    return { ok: false, failure: failure("You can't repost your own post", 400) };
  }
  if (post.user_id !== userId && (await blockedEitherWay(userId, post.user_id))) {
    return { ok: false, failure: failure(refused, 403) };
  }
  return { ok: true, post };
}

export type RepostResult = { success: true; reposted: boolean } | WriteFailure;

/** Repost (on) or undo it (off). Both are idempotent. */
export async function setRepost(ctx: WriteContext, postId: string, on: boolean): Promise<RepostResult> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) return failure("Post not found", 404);
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;
  const admin = createAdminClient();

  if (!on) {
    const { error } = await admin
      .from("reposts")
      .delete()
      .eq("user_id", ctx.userId)
      .eq("original_fragment_id", postId);
    if (error) {
      console.error("[reposts] undo failed:", error);
      return failure("Couldn't undo that repost", 500);
    }
    // Take back the notification too, so repost / undo / repost can't
    // notify the author over and over.
    await admin
      .from("notifications")
      .delete()
      .eq("actor_id", ctx.userId)
      .eq("type", "repost")
      .eq("fragment_id", postId);
    revalidatePath(`/post/${postId}`);
    return { success: true, reposted: false };
  }

  const checked = await repostableOriginal(ctx, postId, "repost");
  if (!checked.ok) return checked.failure;

  const { error } = await admin
    .from("reposts")
    .insert({ user_id: ctx.userId, original_fragment_id: postId });
  if (error) {
    // Already reposted: nothing to do, and no second notification.
    if (error.code === "23505") return { success: true, reposted: true };
    // The database refused it (it changed since the check above).
    if (error.code === "23514") return failure(NOT_REPOSTABLE, 403);
    console.error("[reposts] repost failed:", error);
    return failure("Couldn't repost that", 500);
  }

  const { error: notifyError } = await admin.from("notifications").insert({
    user_id: checked.post.user_id,
    actor_id: ctx.userId,
    type: "repost",
    fragment_id: postId,
  });
  if (notifyError) console.error("[reposts] notification failed:", notifyError);

  revalidatePath(`/post/${postId}`);
  return { success: true, reposted: true };
}

/**
 * A new quote post is up: tell the original's author ("quoted your post"),
 * from "Anonymous" if the quote is anonymous. Not for your own post, a
 * draft or a scheduled post (the cron route sends it when it goes live).
 */
export async function notifyQuote(writerId: string, quotePostId: string): Promise<void> {
  const admin = createAdminClient();
  const { data: quote } = await admin
    .from("fragments")
    .select("user_id, quote_of, is_draft, published_at, deleted_at")
    .eq("id", quotePostId)
    .maybeSingle();
  if (!quote?.quote_of || quote.is_draft || quote.deleted_at) return;
  if (!quote.published_at || new Date(quote.published_at) > new Date()) return;
  const { data: original } = await admin
    .from("fragments")
    .select("user_id")
    .eq("id", quote.quote_of)
    .maybeSingle();
  const authorId = original?.user_id as string | undefined;
  if (!authorId || authorId === writerId || isAnonymousAuthor(authorId)) return;
  if (await blockedEitherWay(writerId, authorId)) return;
  // Once per quote post.
  const { data: existing } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", authorId)
    .eq("type", "quote")
    .eq("fragment_id", quotePostId)
    .limit(1);
  if (existing && existing.length > 0) return;
  const { error } = await admin.from("notifications").insert({
    user_id: authorId,
    actor_id: quote.user_id,
    type: "quote",
    fragment_id: quotePostId,
  });
  if (error) console.error("[reposts] quote notification failed:", error);
}
