import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import { slugify } from "@/utils/slug";
import { sanitizePostHtml } from "@/utils/sanitize-html";
import { containsSelfHarm, flagSelfHarm } from "@/lib/crisis/self-harm";
import { pushNewChapter } from "@/lib/push/events";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Post writes. Shared by the server actions (src/actions/fragment-actions.ts)
 * and the JSON API (src/app/api/posts, docs/api.md). Every save is sanitised,
 * checked for self-harm language and harmful text, and rate limited, then
 * written with the service role (users can't write posts directly since
 * migration 006). Server only.
 */

export const MAX_POST_LENGTH = 50000;
export const MAX_POST_TITLE_LENGTH = 300;
const VISIBILITIES = ["public", "followers", "mutuals", "ghost"] as const;
export type PostVisibility = (typeof VISIBILITIES)[number];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PostInput = {
  title?: string | null;
  content: string;
  commentsOpen?: boolean;
  reactionsOpen?: boolean;
  isNsfw?: boolean;
  isDraft?: boolean;
  communityId?: string | null;
  tagIds?: string[];
  seriesTitle?: string | null;
  seriesPosition?: number | null;
  scheduledFor?: string | null;
  visibility?: PostVisibility;
  /** Updates only: the post's current published_at (kept when re-saving). */
  publishedAt?: string | null;
};

export type PostSuccess<T> = {
  success: true;
  data: T;
  /** Self-harm language: the post is up, show the author crisis resources. */
  showCrisisResources: boolean;
};

export type PostResult<T> = PostSuccess<T> | WriteFailure;

function resolveSeries(seriesTitle?: string | null, seriesPosition?: number | null) {
  const trimmed = seriesTitle?.trim();
  if (!trimmed) return { series_slug: null, series_title: null, series_position: null };
  const slug = slugify(trimmed);
  if (!slug) return { series_slug: null, series_title: null, series_position: null };
  return {
    series_slug: slug,
    series_title: trimmed,
    series_position:
      Number.isFinite(seriesPosition) && (seriesPosition as number) > 0
        ? Math.floor(seriesPosition as number)
        : null,
  };
}

function resolvePublishedAt(isDraft: boolean, scheduledFor?: string | null, fallback?: string | null) {
  if (isDraft) return null;
  if (scheduledFor) {
    const d = new Date(scheduledFor);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  return fallback ?? new Date().toISOString();
}

/** Live now (not a draft, not scheduled for later)? */
function isLive(isDraft: boolean, publishedAt: string | null): boolean {
  return !isDraft && !!publishedAt && new Date(publishedAt) <= new Date();
}

/** Sanitise and validate the parts every save shares. */
function prepare(input: PostInput):
  | { ok: true; content: string; title: string; visibility?: PostVisibility }
  | { ok: false; failure: WriteFailure } {
  if (!input || typeof input !== "object") {
    return { ok: false, failure: failure("Post content is required", 400) };
  }
  // Keep only what the editor produces (no style or other attributes).
  const content = sanitizePostHtml(typeof input.content === "string" ? input.content : "");
  if (!content || content.trim().length === 0) {
    return { ok: false, failure: failure("Post content is required", 400) };
  }
  if (content.length > MAX_POST_LENGTH) {
    return { ok: false, failure: failure("Post content is too long", 400) };
  }
  const title = typeof input.title === "string" ? input.title : "";
  if (title.length > MAX_POST_TITLE_LENGTH) {
    return {
      ok: false,
      failure: failure(`Post title must be ${MAX_POST_TITLE_LENGTH} characters or less`, 400),
    };
  }
  if (input.visibility !== undefined && !VISIBILITIES.includes(input.visibility)) {
    return { ok: false, failure: failure("Unknown visibility", 400) };
  }
  return { ok: true, content, title, visibility: input.visibility };
}

/** Harmful text (not self-harm) goes to the queue as a keyword flag. */
async function queueKeywordFlag(postId: string, reason: string, riskLevel: string) {
  const { error } = await createAdminClient().from("posts_moderation").insert({
    post_id: postId,
    reported_by: null,
    reason,
    risk_level: riskLevel,
    status: "pending",
  });
  if (error) console.error("[posts] keyword flag failed:", error);
}

export async function createPost(
  ctx: WriteContext,
  input: PostInput,
): Promise<PostResult<{ id: string }>> {
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const prepared = prepare(input);
  if (!prepared.ok) return prepared.failure;
  const { content, title } = prepared;

  const communityId = input.communityId || "";
  if (communityId && !UUID_RE.test(communityId)) {
    return failure("Community not found", 404);
  }

  // Community bans and post permissions.
  if (communityId) {
    const [{ data: ban }, { data: community }, { data: membership }] = await Promise.all([
      ctx.supabase
        .from("community_bans")
        .select("expires_at")
        .eq("community_id", communityId)
        .eq("user_id", ctx.userId)
        .maybeSingle(),
      ctx.supabase
        .from("communities")
        .select("post_permission, created_by")
        .eq("id", communityId)
        .single(),
      ctx.supabase
        .from("community_members")
        .select("role")
        .eq("community_id", communityId)
        .eq("user_id", ctx.userId)
        .maybeSingle(),
    ]);

    if (ban && (!ban.expires_at || new Date(ban.expires_at) > new Date())) {
      return failure("You are banned from this community", 403);
    }
    if (!community) return failure("Community not found", 404);
    if (!membership) return failure("You must be a member to post here", 403);
    const perm = (community as { post_permission?: string }).post_permission ?? "members";
    if (perm === "mods" && membership.role !== "admin" && membership.role !== "moderator") {
      return failure("Only mods can post in this community", 403);
    }
  }

  const textMod = moderateText(`${title} ${content}`);
  // Self-harm language (the DM term list): still publishes, but goes to the
  // top of the admin queue and the author sees crisis resources.
  const selfHarm = containsSelfHarm(title, content);
  const isDraft = !!input.isDraft;
  const isNsfw = !!input.isNsfw || textMod.nsfw;
  const publishedAt = resolvePublishedAt(isDraft, input.scheduledFor);
  const series = resolveSeries(input.seriesTitle, input.seriesPosition);

  const { data: fragment, error } = await createAdminClient()
    .from("fragments")
    .insert({
      user_id: ctx.userId,
      title,
      content,
      comments_open: input.commentsOpen ?? true,
      reactions_open: input.reactionsOpen ?? true,
      is_nsfw: isNsfw,
      is_draft: isDraft,
      community_id: communityId || null,
      published_at: publishedAt,
      visibility: prepared.visibility ?? "public",
      ...series,
    })
    .select("id")
    .single();

  if (error || !fragment) {
    console.error("Error creating fragment:", error);
    return failure("Failed to create post", 500);
  }

  // Self-harm: a top-priority flag (once it's published; staff can't see
  // drafts) and a push to staff. Otherwise harmful text is flagged.
  if (selfHarm) {
    if (!isDraft) after(() => flagSelfHarm({ postId: fragment.id }));
  } else if (textMod.flagged) {
    await queueKeywordFlag(fragment.id, textMod.reasons.join(", "), textMod.riskLevel);
  }

  const tagIds = Array.isArray(input.tagIds)
    ? input.tagIds.filter((t) => typeof t === "string" && UUID_RE.test(t)).slice(0, 20)
    : [];
  if (tagIds.length > 0) {
    // As the user: the policy checks they own the post.
    await ctx.supabase
      .from("fragments_tags")
      .insert(tagIds.map((tagId) => ({ fragment_id: fragment.id, tag_id: tagId })));
  }

  // A new chapter of a story: push its followers. Scheduled chapters are
  // pushed by /api/cron/publish-scheduled when they go live.
  if (series.series_slug && isLive(isDraft, publishedAt)) {
    after(() => pushNewChapter(fragment.id));
  }

  revalidatePath("/explore");
  return { success: true, data: { id: fragment.id }, showCrisisResources: selfHarm };
}

export async function updatePost(
  ctx: WriteContext,
  postId: string,
  input: PostInput,
): Promise<PostResult<{ id: string }>> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) {
    return failure("Post not found", 404);
  }

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const { data: existing } = await ctx.supabase
    .from("fragments")
    .select("user_id, deleted_at, published_at")
    .eq("id", postId)
    .maybeSingle();
  if (!existing || existing.user_id !== ctx.userId) {
    return failure("You can only edit your own posts", 403);
  }
  if (existing.deleted_at) {
    return failure("This post was removed and can't be edited", 403);
  }

  const prepared = prepare(input);
  if (!prepared.ok) return prepared.failure;
  const { content, title } = prepared;

  const textMod = moderateText(`${title} ${content}`);
  const selfHarm = containsSelfHarm(title, content);
  const isDraft = !!input.isDraft;
  const isNsfw = !!input.isNsfw || textMod.nsfw;
  const publishedAt = resolvePublishedAt(
    isDraft,
    input.scheduledFor,
    input.publishedAt ?? existing.published_at ?? null,
  );
  const series = resolveSeries(input.seriesTitle, input.seriesPosition);

  const { error } = await createAdminClient()
    .from("fragments")
    .update({
      title,
      content,
      comments_open: input.commentsOpen ?? true,
      reactions_open: input.reactionsOpen ?? true,
      is_nsfw: isNsfw,
      is_draft: isDraft,
      community_id: input.communityId || null,
      published_at: publishedAt,
      ...series,
      ...(prepared.visibility !== undefined ? { visibility: prepared.visibility } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", postId)
    .eq("user_id", ctx.userId);

  if (error) {
    console.error("Error updating fragment:", error);
    return failure("Failed to update post", 500);
  }

  // Self-harm at top priority once published (flagSelfHarm skips it if a
  // flag is already pending); other harmful text as a keyword flag.
  if (selfHarm) {
    if (!isDraft) after(() => flagSelfHarm({ postId }));
  } else if (textMod.flagged) {
    await queueKeywordFlag(postId, textMod.reasons.join(", "), textMod.riskLevel);
  }

  // Published from a draft: a new chapter for story followers (each post is
  // pushed at most once, so later edits don't push again).
  if (series.series_slug && isLive(isDraft, publishedAt)) {
    after(() => pushNewChapter(postId));
  }

  revalidatePath(`/post/${postId}`);
  return { success: true, data: { id: postId }, showCrisisResources: selfHarm };
}

/** Owners delete their own posts (RLS still allows this directly). */
export async function deletePost(
  ctx: WriteContext,
  postId: string,
): Promise<{ success: true } | WriteFailure> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) {
    return failure("Post not found", 404);
  }
  const { data: existing } = await ctx.supabase
    .from("fragments")
    .select("user_id")
    .eq("id", postId)
    .maybeSingle();
  if (!existing || existing.user_id !== ctx.userId) {
    return failure("You can only delete your own posts", 403);
  }

  const { error } = await ctx.supabase.from("fragments").delete().eq("id", postId);
  if (error) {
    console.error("Error deleting fragment:", error);
    return failure("Failed to delete post", 500);
  }
  revalidatePath("/explore");
  return { success: true };
}
