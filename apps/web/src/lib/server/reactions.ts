import { rpcAs } from "@/lib/server/act-as";
import { after } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { pushReaction } from "@/lib/push/events";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { loadReactionRows, loadReactionSummaries } from "@/lib/reaction-summaries";
import { isReactionAllowed, isReactionKey, type ReactionSummary } from "@ostracon/shared/reactions";

/**
 * Post reactions (migration 010), for the server action and the JSON API
 * (/api/posts/:id/reaction). The write runs as the user through
 * set_fragment_reaction(), so row-level security and the reaction trigger
 * decide what's allowed: a known key (migration 029), and on a sensitive
 * post only Support and Relate. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReactionResult = { success: true; reactions: ReactionSummary } | WriteFailure;

/** A post's reactions as the caller sees them. */
export async function getPostReactions(
  ctx: WriteContext,
  fragmentId: string,
): Promise<ReactionResult> {
  if (typeof fragmentId !== "string" || !UUID_RE.test(fragmentId)) {
    return failure("Post not found", 404);
  }
  const summaries = await loadReactionSummaries(ctx.supabase, [fragmentId]);
  const reactions = summaries[fragmentId];
  return reactions ? { success: true, reactions } : failure("Post not found", 404);
}

/**
 * Set the caller's reaction on a post, or remove it with null. One reaction
 * per person per post (unique in the database since migration 019): a
 * different one replaces yours. Returns the post's reactions afterwards.
 */
export async function setPostReaction(
  ctx: WriteContext,
  fragmentId: string,
  reaction: string | null,
): Promise<ReactionResult> {
  if (typeof fragmentId !== "string" || !UUID_RE.test(fragmentId)) {
    return failure("Post not found", 404);
  }
  if (reaction !== null && !isReactionKey(reaction)) {
    return failure("Unknown reaction", 400);
  }

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  // Before: to notify only when the reaction actually changes.
  const row = (await loadReactionRows(ctx.supabase, [fragmentId]))[fragmentId];
  if (!row) return failure("Post not found", 404);
  const before = row.reactions;
  if (reaction !== null && !isReactionAllowed(reaction, row)) {
    return failure("That reaction isn't available on this post", 400);
  }

  const { error } = await rpcAs(ctx.userId, "set_fragment_reaction", {
    p_fragment_id: fragmentId,
    p_reaction: reaction,
  });
  if (error) {
    switch (error.code) {
      case "P0002":
        return failure("Post not found", 404);
      case "22023":
        return failure("That reaction isn't available on this post", 400);
      case "42501":
        return failure("Reactions are turned off on this post", 403);
      default:
        console.error("[reactions] set failed:", error);
        return failure("Failed to update reaction", 500);
    }
  }

  const reactions =
    (await loadReactionSummaries(ctx.supabase, [fragmentId]))[fragmentId] ?? before;

  if (reaction !== null && before.viewerReaction !== reaction) {
    // The author hears about it (not about their own). For an anonymous
    // post user_id is the placeholder and the database finds the real author.
    const { data: post } = await ctx.supabase
      .from("fragments")
      .select("user_id")
      .eq("id", fragmentId)
      .maybeSingle();
    if (post && post.user_id !== ctx.userId) {
      const { error: notifyError } = await rpcAs(ctx.userId, "create_notification", {
        p_user_id: post.user_id,
        p_type: "reaction",
        p_fragment_id: fragmentId,
      });
      if (notifyError && notifyError.code !== "42501") {
        console.error("[reactions] notification failed:", notifyError);
      }
      after(() => pushReaction(ctx.userId, fragmentId, reaction));
    }
  }

  return { success: true, reactions };
}
