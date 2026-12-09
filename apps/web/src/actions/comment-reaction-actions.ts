"use server";

import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { reactionTypeId } from "@ostracon/shared/reactions";
import { setCommentLike } from "@/lib/server/comment-reactions";

/**
 * The comment like button (src/lib/server/comment-reactions.ts;
 * PUT/DELETE /api/comments/:id/reactions run the same code).
 */

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

export async function toggleCommentReaction(
  commentId: string,
  type: string = "like",
): Promise<ActionResult<{ liked: boolean; likeCount: number }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  // Comments have a single reaction: the like.
  if (!reactionTypeId(type)) return { success: false, error: "Unknown reaction" };

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await setCommentLike(ctx, commentId, "toggle");
  if (!result.success) return { success: false, error: result.error };
  return { success: true, data: { liked: result.liked, likeCount: result.likeCount } };
}
