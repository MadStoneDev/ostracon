import { rpcAs } from "@/lib/server/act-as";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { checkCanWrite, failure, type WriteFailure } from "@/lib/server/write-auth";
import { blockedEitherWay } from "@/lib/server/relationships";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { LIKE_REACTION_TYPE_ID } from "@ostracon/shared/reactions";
import {
  commentLikeRefusal,
  shouldNotifyCommentLike,
  wantsLike,
  type CommentLikeIntent,
} from "@/lib/comment-likes";

/**
 * The comment like, for the web's server action
 * (src/actions/comment-reaction-actions.ts) and
 * PUT/DELETE /api/comments/:id/reactions. Since migration 018 signed-in
 * clients can't write comment_reactions: the checks run here, as the caller
 * (row-level security decides whether they can see the comment and its
 * post), and the row is written with the service role. Callers check who is
 * asking and the rate limit. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Caller = { userId: string; supabase: SupabaseClient };

export type CommentLikeResult =
  | { success: true; liked: boolean; likeCount: number }
  | WriteFailure;

async function likeCount(caller: Caller, commentId: string): Promise<number> {
  // Callers read only their own likes (migration 032); the count comes from
  // comment_like_summaries(), for comments they can see.
  const { data, error } = await caller.supabase.rpc("comment_like_summaries", { p_comment_ids: [commentId] });
  if (error) console.error("[comment likes] count failed:", error);
  return ((data ?? []) as { like_count: number }[])[0]?.like_count ?? 0;
}

/**
 * Like (true), unlike (false) or flip ("toggle") the caller's like on a
 * comment. Liking what you already like, or unliking what you don't, changes
 * nothing. Answers with the like and the comment's like count afterwards.
 */
export async function setCommentLike(
  caller: Caller,
  commentId: string,
  intent: CommentLikeIntent,
): Promise<CommentLikeResult> {
  if (typeof commentId !== "string" || !UUID_RE.test(commentId)) {
    return failure("Comment not found", 404);
  }

  const blockedAccount = await checkCanWrite(caller.userId);
  if (blockedAccount) return blockedAccount;

  const { data: existing, error: readError } = await caller.supabase
    .from("comment_reactions")
    .select("id")
    .eq("comment_id", commentId)
    .eq("user_id", caller.userId)
    .eq("type", LIKE_REACTION_TYPE_ID)
    .maybeSingle();
  if (readError) {
    console.error("[comment likes] read failed:", readError);
    return failure("Failed to update like", 500);
  }

  const admin = createAdminClient();

  // Unlike: always allowed, even if the comment or post is gone from view.
  if (!wantsLike(!!existing, intent)) {
    if (existing) {
      const { error } = await admin
        .from("comment_reactions")
        .delete()
        .eq("comment_id", commentId)
        .eq("user_id", caller.userId)
        .eq("type", LIKE_REACTION_TYPE_ID);
      if (error) {
        console.error("[comment likes] delete failed:", error);
        return failure("Failed to remove like", 500);
      }
    }
    return { success: true, liked: false, likeCount: await likeCount(caller, commentId) };
  }

  // Like: a comment and post the caller can see, and no block with its author.
  const { data: comment } = await caller.supabase
    .from("fragment_comments")
    .select("id, user_id, fragment_id, deleted_at")
    .eq("id", commentId)
    .maybeSingle();
  const { data: post } = comment
    ? await caller.supabase
        .from("fragments")
        .select("id, is_draft, deleted_at")
        .eq("id", comment.fragment_id)
        .maybeSingle()
    : { data: null };

  const anonymous = !!comment && isAnonymousAuthor(comment.user_id as string);
  // The real author of an "Anonymous · author" comment: looked up with the
  // service role, used only for the block and the caller's own comment, and
  // never returned.
  let authorId: string | null = comment ? (comment.user_id as string) : null;
  if (comment && anonymous) {
    const { data: real } = await admin
      .from("comment_authors")
      .select("user_id")
      .eq("comment_id", commentId)
      .maybeSingle();
    authorId = (real?.user_id as string | undefined) ?? null;
  }
  const ownComment = authorId === caller.userId;
  const blocked = !!authorId && !ownComment && (await blockedEitherWay(caller.userId, authorId));

  const refusal = commentLikeRefusal({
    comment: comment ? { deleted: !!comment.deleted_at } : null,
    post: post ? { isDraft: !!post.is_draft, deleted: !!post.deleted_at } : null,
    blocked,
    anonymous,
  });
  if (refusal) return failure(refusal.error, refusal.status);

  let inserted = false;
  if (!existing) {
    const { data: rows, error } = await admin
      .from("comment_reactions")
      .upsert(
        { comment_id: commentId, user_id: caller.userId, type: LIKE_REACTION_TYPE_ID },
        { onConflict: "comment_id,user_id,type", ignoreDuplicates: true },
      )
      .select("id");
    if (error) {
      console.error("[comment likes] insert failed:", error);
      return failure("Failed to add like", 500);
    }
    inserted = (rows ?? []).length > 0;
  }

  if (shouldNotifyCommentLike({ inserted, blocked, ownComment })) {
    // As the caller: create_notification checks the like is theirs, and
    // sends a like on an anonymous comment (user_id the placeholder) to its
    // real author.
    const { error } = await rpcAs(caller.userId, "create_notification", {
      p_user_id: comment!.user_id,
      p_type: "comment_reaction",
      p_fragment_id: comment!.fragment_id,
      p_comment_id: commentId,
    });
    if (error && error.code !== "42501") {
      console.error("[comment likes] notification failed:", error);
    }
  }

  return { success: true, liked: true, likeCount: await likeCount(caller, commentId) };
}
