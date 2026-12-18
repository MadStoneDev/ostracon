import { rpcAs } from "@/lib/server/act-as";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import { notifyMentions } from "@/lib/server/mentions";
import { validateTextContent } from "@/utils/validation";
import { sanitizePostHtml } from "@/utils/sanitize-html";
import { containsSelfHarm, flagSelfHarm } from "@/lib/crisis/self-harm";
import { pushCommentReply, pushReply } from "@/lib/push/events";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

/**
 * Comment writes, shared by the server actions
 * (src/utils/supabase/comment-actions.ts) and the JSON API
 * (src/app/api/posts/[id]/comments, src/app/api/comments/[id]). Sanitised,
 * checked for self-harm language and harmful text, rate limited, then written
 * with the service role. Server only.
 */

export const MAX_COMMENT_LENGTH = 5000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CommentResult<T> =
  | {
      success: true;
      data: T;
      /** Self-harm language: the comment is up, show the crisis panel. */
      showCrisisResources: boolean;
    }
  | WriteFailure;

function prepare(raw: unknown): { ok: true; content: string } | { ok: false; failure: WriteFailure } {
  // Keep only what the editor produces (no style or other attributes).
  const content = sanitizePostHtml(String(raw ?? "")).trim();
  if (!content) return { ok: false, failure: failure("Comment content is required", 400) };
  const lengthError = validateTextContent(content, MAX_COMMENT_LENGTH, "Comment");
  if (lengthError) return { ok: false, failure: failure(lengthError, 400) };
  return { ok: true, content };
}

async function queueKeywordFlag(postId: string, commentId: string, reasons: string[], riskLevel: string) {
  const { error } = await createAdminClient().from("posts_moderation").insert({
    post_id: postId,
    comment_id: commentId,
    reported_by: null,
    reason: `Comment flagged: ${reasons.join(", ")}`,
    risk_level: riskLevel,
    status: "pending",
  });
  if (error) console.error("[comments] keyword flag failed:", error);
}

/**
 * Did the caller write this comment? A comment the author of an anonymous
 * post left on it belongs to the placeholder (migration 008); its real
 * author is in comment_authors, readable only by them.
 */
async function isOwnComment(ctx: WriteContext, commentId: string, userId: string): Promise<boolean> {
  if (userId === ctx.userId) return true;
  if (!isAnonymousAuthor(userId)) return false;
  const { data } = await ctx.supabase
    .from("comment_authors")
    .select("comment_id")
    .eq("comment_id", commentId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  return !!data;
}

export async function createComment(
  ctx: WriteContext,
  postId: string,
  rawContent: unknown,
  /** Reply to this top-level comment on the same post (one level only). */
  rawParentId?: unknown,
): Promise<CommentResult<{ id: string }>> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) {
    return failure("Post not found", 404);
  }
  const parentId =
    rawParentId === undefined || rawParentId === null || rawParentId === "" ? null : rawParentId;
  if (parentId !== null && (typeof parentId !== "string" || !UUID_RE.test(parentId))) {
    return failure("Comment not found", 404);
  }
  const prepared = prepare(rawContent);
  if (!prepared.ok) return prepared.failure;
  const { content } = prepared;

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  // As the user: RLS decides whether they can see the post at all (drafts,
  // visibility, deleted). The insert policy used to allow comments on any
  // post id, including closed or hidden ones.
  const { data: post } = await ctx.supabase
    .from("fragments")
    .select("id, user_id, comments_open, is_draft, deleted_at")
    .eq("id", postId)
    .maybeSingle();
  if (!post || post.is_draft || post.deleted_at) return failure("Post not found", 404);
  if (post.comments_open === false) return failure("Comments are closed on this post", 403);

  // A reply: to a visible top-level comment on this post (the database
  // checks the same, migration 011).
  let parent: { id: string; user_id: string } | null = null;
  if (parentId) {
    const { data } = await ctx.supabase
      .from("fragment_comments")
      .select("id, user_id, fragment_id, parent_id, deleted_at")
      .eq("id", parentId)
      .maybeSingle();
    if (!data || data.deleted_at || data.fragment_id !== postId) {
      return failure("That comment isn't there any more", 404);
    }
    if (data.parent_id) return failure("Replies go one level deep: reply to the comment instead", 400);
    parent = { id: data.id as string, user_id: data.user_id as string };
  }

  const textMod = moderateText(content);
  const selfHarm = containsSelfHarm(content);

  const { data: comment, error } = await createAdminClient()
    .from("fragment_comments")
    .insert({ fragment_id: postId, user_id: ctx.userId, content, parent_id: parent?.id ?? null })
    .select("id")
    .single();
  if (error || !comment) {
    console.error("Error creating comment:", error);
    return failure("Failed to create comment", 500);
  }

  if (selfHarm) {
    after(() => flagSelfHarm({ postId, commentId: comment.id }));
  } else if (textMod.flagged) {
    await queueKeywordFlag(postId, comment.id, textMod.reasons, textMod.riskLevel);
  }

  // A reply notifies the comment's author ("replied to your comment"; the
  // database finds the real author of an anonymous one and skips you). The
  // post's author hears about it as a comment, unless they wrote that
  // comment (anonymous ones included: both are the placeholder then).
  if (parent) {
    const { error: replyError } = await rpcAs(ctx.userId, "create_notification", {
      p_user_id: parent.user_id,
      p_type: "reply",
      p_fragment_id: postId,
      p_comment_id: comment.id,
    });
    if (replyError) console.error("[comments] reply notification failed:", replyError);
    after(() => pushCommentReply(ctx.userId, postId, comment.id));
  }

  if (post.user_id !== ctx.userId && post.user_id !== parent?.user_id) {
    // As the commenter: create_notification checks they wrote this comment.
    await rpcAs(ctx.userId, "create_notification", {
      p_user_id: post.user_id,
      p_type: "comment",
      p_fragment_id: postId,
      p_comment_id: comment.id,
    });
    after(() => pushReply(ctx.userId, postId, comment.id));
  }

  // People it @mentions (not across a block, only if they can see the post).
  after(() => notifyMentions({ writerId: ctx.userId, postId, commentId: comment.id, content }).then(() => {}));

  revalidatePath(`/post/${postId}`);
  return { success: true, data: { id: comment.id }, showCrisisResources: selfHarm };
}

export async function updateComment(
  ctx: WriteContext,
  commentId: string,
  rawContent: unknown,
): Promise<CommentResult<{ id: string }>> {
  if (typeof commentId !== "string" || !UUID_RE.test(commentId)) {
    return failure("Comment not found", 404);
  }
  const prepared = prepare(rawContent);
  if (!prepared.ok) return prepared.failure;
  const { content } = prepared;

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const { data: comment } = await ctx.supabase
    .from("fragment_comments")
    .select("fragment_id, user_id, deleted_at, content")
    .eq("id", commentId)
    .maybeSingle();
  if (!comment) return failure("Comment not found", 404);
  if (!(await isOwnComment(ctx, commentId, comment.user_id))) {
    return failure("Not authorized to edit this comment", 403);
  }
  if (comment.deleted_at) return failure("This comment was removed and can't be edited", 403);

  // Edit history and is_edited ("· edited", only when the words changed)
  // are written by the database (track_comment_edit trigger).
  const { error } = await createAdminClient()
    .from("fragment_comments")
    .update({ content, updated_at: new Date().toISOString() })
    .eq("id", commentId)
    .eq("user_id", comment.user_id);
  if (error) {
    console.error("Error editing comment:", error);
    return failure("Failed to edit comment", 500);
  }

  const selfHarm = containsSelfHarm(content);
  if (selfHarm) {
    after(() => flagSelfHarm({ postId: comment.fragment_id, commentId }));
  } else {
    // Edits were never checked for harmful text before.
    const textMod = moderateText(content);
    if (textMod.flagged) {
      await queueKeywordFlag(comment.fragment_id, commentId, textMod.reasons, textMod.riskLevel);
    }
  }

  // Only people the edit newly mentions.
  const previous = (comment as { content?: string | null }).content ?? "";
  after(() =>
    notifyMentions({ writerId: ctx.userId, postId: comment.fragment_id, commentId, content, previous }).then(() => {}),
  );

  revalidatePath(`/post/${comment.fragment_id}`);
  return { success: true, data: { id: commentId }, showCrisisResources: selfHarm };
}

/** Owners delete their own comments. */
export async function removeOwnComment(
  ctx: WriteContext,
  commentId: string,
): Promise<{ success: true } | WriteFailure> {
  if (typeof commentId !== "string" || !UUID_RE.test(commentId)) {
    return failure("Comment not found", 404);
  }
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);
  const { data: comment } = await ctx.supabase
    .from("fragment_comments")
    .select("fragment_id, user_id")
    .eq("id", commentId)
    .maybeSingle();
  if (!comment) return failure("Comment not found", 404);
  if (!(await isOwnComment(ctx, commentId, comment.user_id))) {
    return failure("Not authorized to delete this comment", 403);
  }

  const { error } = await createAdminClient().from("fragment_comments").delete().eq("id", commentId);
  if (error) {
    console.error("Error deleting comment:", error);
    return failure("Failed to delete comment", 500);
  }
  revalidatePath(`/post/${comment.fragment_id}`);
  return { success: true };
}
