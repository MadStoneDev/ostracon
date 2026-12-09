"use server";

import { createClient } from "@/utils/supabase/server";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { createComment, removeOwnComment, updateComment } from "@/lib/server/comments";
import { anonymousCommentLabel } from "@ostracon/shared/anonymous";

export async function fetchPostComments(postId: string, currentUserId?: string) {
  if (!postId) return [];

  const supabase = await createClient();
  if (!currentUserId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    currentUserId = user?.id;
  }

  try {
    // First, fetch the comments
    const { data: comments, error } = await supabase
      .from("fragment_comments")
      .select(
        `
        id,
        content,
        created_at,
        user_id,
        fragment_id,
        parent_id,
        is_edited
      `,
      )
      .eq("fragment_id", postId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching comments:", error);
      return [];
    }

    if (!comments || comments.length === 0) {
      return [];
    }

    // Get unique user IDs
    const userIds = [...new Set(comments.map((comment) => comment.user_id))];

    // Fetch all users in one query
    const { data: usersData, error: usersError } = await supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url")
      .in("id", userIds);

    if (usersError) {
      console.error("Error fetching users:", usersError);
      return [];
    }

    // Create a map for quick user lookup
    const userMap: Record<string, any> = {};
    if (usersData) {
      usersData.forEach((user) => {
        userMap[user.id] = user;
      });
    }

    // Batch-fetch comment reactions
    const commentIds = comments.map((c) => c.id);

    const { data: reactionCounts } = await supabase
      .from("comment_reactions")
      .select("comment_id")
      .in("comment_id", commentIds);

    // Count reactions per comment
    const reactionCountMap: Record<string, number> = {};
    if (reactionCounts) {
      reactionCounts.forEach((r) => {
        reactionCountMap[r.comment_id] = (reactionCountMap[r.comment_id] || 0) + 1;
      });
    }

    // The viewer's own comments left as "Anonymous · author" (migration 008:
    // comment_authors shows each user only their own rows).
    const ownAnonymous = new Set<string>();
    if (currentUserId && comments.some((c) => anonymousCommentLabel(c.user_id))) {
      const { data: mine } = await supabase
        .from("comment_authors")
        .select("comment_id")
        .in("comment_id", commentIds);
      for (const r of mine ?? []) ownAnonymous.add(r.comment_id as string);
    }

    // Check which comments current user has liked
    const userLikedMap: Record<string, boolean> = {};
    if (currentUserId) {
      const { data: userReactions } = await supabase
        .from("comment_reactions")
        .select("comment_id")
        .eq("user_id", currentUserId)
        .in("comment_id", commentIds);

      if (userReactions) {
        userReactions.forEach((r) => {
          userLikedMap[r.comment_id] = true;
        });
      }
    }

    // Join the data manually
    const formattedComments = comments.map((comment) => ({
      id: comment.id,
      content: comment.content,
      created_at: comment.created_at,
      user_id: comment.user_id,
      fragment_id: comment.fragment_id,
      parent_id: (comment as { parent_id?: string | null }).parent_id ?? null,
      is_edited: comment.is_edited || false,
      reaction_count: reactionCountMap[comment.id] || 0,
      user_has_liked: userLikedMap[comment.id] || false,
      is_own: comment.user_id === currentUserId || ownAnonymous.has(comment.id),
      /** "Anonymous · author": the post's anonymous author (no profile link). */
      anonymous_label: anonymousCommentLabel(comment.user_id),
      users: anonymousCommentLabel(comment.user_id)
        ? { username: anonymousCommentLabel(comment.user_id) as string, avatar_url: "" }
        : userMap[comment.user_id]
        ? {
            username: userMap[comment.user_id].username,
            display_name: userMap[comment.user_id].display_name ?? null,
            avatar_url: userMap[comment.user_id].avatar_url,
          }
        : { username: "Unknown", avatar_url: "" },
    }));

    return formattedComments;
  } catch (error) {
    console.error("Error in fetchPostComments:", error);
    return [];
  }
}

/**
 * Comment writes run in src/lib/server/comments.ts (shared with the JSON API):
 * sanitising, the self-harm check, moderation and rate limits, then a
 * service-role write. These actions only find the caller.
 */
export async function addComment(formData: FormData): Promise<{
  success: boolean;
  error?: string;
  /** Self-harm language: the comment is up, show the crisis panel. */
  showCrisisResources?: boolean;
}> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await createComment(
    ctx,
    String(formData.get("postId") ?? ""),
    formData.get("content"),
    formData.get("parentId"),
  );
  return result.success
    ? { success: true, showCrisisResources: result.showCrisisResources }
    : { success: false, error: result.error };
}

export async function deleteComment(commentId: string) {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await removeOwnComment(ctx, commentId);
  return result.success ? { success: true } : { success: false, error: result.error };
}

export async function editComment(
  commentId: string,
  rawContent: string,
): Promise<{ success: boolean; error?: string; showCrisisResources?: boolean }> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await updateComment(ctx, commentId, rawContent);
  return result.success
    ? { success: true, showCrisisResources: result.showCrisisResources }
    : { success: false, error: result.error };
}
