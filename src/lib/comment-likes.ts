/**
 * The comment like (comment_reactions, one "like" per person and comment):
 * the rules the server applies, for the web's server action and
 * PUT/DELETE /api/comments/:id/reactions alike
 * (src/lib/server/comment-reactions.ts). Since migration 018 only the server
 * writes comment_reactions. Import-free for `node --test`.
 */

/** "toggle" flips the caller's like (the web's button); PUT/DELETE set it. */
export type CommentLikeIntent = boolean | "toggle";

export function wantsLike(current: boolean, intent: CommentLikeIntent): boolean {
  return intent === "toggle" ? !current : intent;
}

export type CommentLikeTarget = {
  /** null: the comment isn't there or the caller can't see it. */
  comment: { deleted: boolean } | null;
  /** The post the comment is on, as the caller sees it (null: can't see it). */
  post: { isDraft: boolean; deleted: boolean } | null;
  /**
   * A block either way between the caller and the comment's real author.
   * For an "Anonymous · author" comment the real author is looked up by the
   * server and never revealed.
   */
  blocked: boolean;
  /** The comment belongs to the Anonymous placeholder. */
  anonymous: boolean;
};

export type CommentLikeRefusal = { error: string; status: number };

/**
 * Why the caller can't like this comment, or null. Only adding a like is
 * checked: taking yours back always works.
 *
 * A block on a named comment refuses the like. On an anonymous one it
 * doesn't (refusing would tell the caller who wrote it); the like is stored
 * but its author isn't notified (shouldNotifyCommentLike).
 */
export function commentLikeRefusal(target: CommentLikeTarget): CommentLikeRefusal | null {
  if (!target.comment || target.comment.deleted) return { error: "Comment not found", status: 404 };
  if (!target.post || target.post.isDraft || target.post.deleted) {
    return { error: "Comment not found", status: 404 };
  }
  if (target.blocked && !target.anonymous) {
    return { error: "You can't like comments from someone you've blocked or who has blocked you", status: 403 };
  }
  return null;
}

/**
 * Does the comment's author hear about this like? Only for a new like (not
 * one that was already there), never their own, and never across a block.
 */
export function shouldNotifyCommentLike(args: {
  inserted: boolean;
  blocked: boolean;
  /** The caller wrote the comment (anonymous ones included). */
  ownComment: boolean;
}): boolean {
  return args.inserted && !args.blocked && !args.ownComment;
}
