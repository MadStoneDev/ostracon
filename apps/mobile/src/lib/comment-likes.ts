/**
 * Comment likes through the route (api.md › Comments:
 * PUT/DELETE /api/comments/:id/reactions, `{ liked, likeCount }` back).
 * What to tell the person when the route refuses. Pure, for `node --test`.
 */

export type CommentLike = { liked: boolean; likeCount: number };

/** The route's answer, or null when it isn't one. */
export function readCommentLike(body: unknown): CommentLike | null {
  if (!body || typeof body !== "object") return null;
  const { liked, likeCount } = body as Record<string, unknown>;
  if (typeof liked !== "boolean" || typeof likeCount !== "number" || !Number.isFinite(likeCount)) return null;
  return { liked, likeCount: Math.max(0, Math.floor(likeCount)) };
}

/**
 * A clear message for the route's own refusals: 403 without an account
 * code is a block either way with the comment's author, 404 a comment or
 * post that's gone (or that this account can't see). Null for anything
 * else (rate limits, account refusals, server errors): the general wording
 * applies.
 */
export function commentLikeRefusal(liked: boolean, status: number, body: Record<string, unknown> = {}): string | null {
  if (status === 403 && typeof body.code !== "string") {
    return "You can't like this comment: one of you has blocked the other.";
  }
  if (status === 404) {
    return liked ? "This comment isn't here any more, so it can't be liked." : "This comment isn't here any more.";
  }
  return null;
}
