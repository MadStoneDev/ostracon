"use server";

import { createClient } from "@/utils/supabase/server";
import { validateTextContent } from "@/utils/validation";
import { moderateText } from "@/utils/text-moderation";
import { writeRateLimiter } from "@/utils/rate-limit";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sanitizePostHtml } from "@/utils/sanitize-html";
import { containsSelfHarm, flagSelfHarm } from "@/lib/crisis/self-harm";
import { pushReply } from "@/lib/push/events";

const MAX_COMMENT_LENGTH = 5000;

export async function fetchPostComments(postId: string, currentUserId?: string) {
  if (!postId) return [];

  const supabase = await createClient();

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
      .select("id, username, avatar_url")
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
      is_edited: comment.is_edited || false,
      reaction_count: reactionCountMap[comment.id] || 0,
      user_has_liked: userLikedMap[comment.id] || false,
      users: userMap[comment.user_id]
        ? {
            username: userMap[comment.user_id].username,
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
 * Adds a new comment to a post
 */
export async function addComment(formData: FormData): Promise<{
  success: boolean;
  error?: string;
  /** Self-harm language: the comment is up, show the crisis panel. */
  showCrisisResources?: boolean;
}> {
  const postId = formData.get("postId") as string;
  // Keep only what the editor produces (no style or other attributes).
  const content = sanitizePostHtml(String(formData.get("content") ?? ""));

  if (!content?.trim()) {
    return { success: false, error: "Comment content is required" };
  }

  const lengthError = validateTextContent(content.trim(), MAX_COMMENT_LENGTH, "Comment");
  if (lengthError) {
    return { success: false, error: lengthError };
  }

  try {
    const supabase = await createClient();

    // Get the current user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    const { success: allowed } = await writeRateLimiter.limit(user.id);
    if (!allowed) {
      return { success: false, error: "Too many requests. Please slow down." };
    }

    // Text moderation on comments. Self-harm language still publishes but
    // goes to the top of /admin/reports, and the author sees crisis resources.
    const textMod = moderateText(content.trim());
    const selfHarm = containsSelfHarm(content);

    // Insert the comment
    const { data: commentData, error } = await supabase
      .from("fragment_comments")
      .insert({
        fragment_id: postId,
        user_id: user.id,
        content: content.trim(),
      })
      .select("id")
      .single();

    if (error) throw error;

    // Flag harmful comments for moderation review
    if (selfHarm) {
      const commentId = commentData?.id ?? null;
      after(() => flagSelfHarm({ postId, commentId }));
    } else if (textMod.flagged) {
      await supabase.from("posts_moderation").insert({
        post_id: postId,
        reported_by: null,
        reason: `Comment flagged: ${textMod.reasons.join(", ")}`,
        risk_level: textMod.riskLevel,
        status: "pending",
      });
    }

    // Create a notification for the post owner
    const { data: postData } = await supabase
      .from("fragments")
      .select("user_id")
      .eq("id", postId)
      .single();

    if (postData && postData.user_id !== user.id) {
      // Only create notification if the commenter is not the post owner
      await supabase.rpc("create_notification", {
        p_user_id: postData.user_id,
        p_type: "comment",
        p_fragment_id: postId,
        p_comment_id: commentData?.id ?? null,
      });
      after(() => pushReply(user.id, postId, commentData?.id ?? null));
    }

    // Revalidate the post page to show the new comment
    revalidatePath(`/post/${postId}`);

    return { success: true, showCrisisResources: selfHarm };
  } catch (error) {
    console.error("Error creating comment:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to create comment" };
  }
}

export async function deleteComment(commentId: string) {
  if (!commentId) {
    return { success: false, error: "Comment ID is required" };
  }

  try {
    const supabase = await createClient();

    // Get the current user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    const { data: comment, error: fetchError } = await supabase
      .from("fragment_comments")
      .select("fragment_id, user_id")
      .eq("id", commentId)
      .single();

    if (fetchError) {
      throw fetchError;
    }

    if (comment.user_id !== user.id) {
      return { success: false, error: "Not authorized to delete this comment" };
    }

    const { error: deleteError } = await supabase
      .from("fragment_comments")
      .delete()
      .eq("id", commentId);

    if (deleteError) throw deleteError;

    revalidatePath(`/post/${comment.fragment_id}`);

    return { success: true };
  } catch (error) {
    console.error("Error deleting comment:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to delete comment" };
  }
}

export async function editComment(
  commentId: string,
  rawContent: string,
): Promise<{ success: boolean; error?: string; showCrisisResources?: boolean }> {
  // Keep only what the editor produces (no style or other attributes).
  const newContent = sanitizePostHtml(String(rawContent ?? ""));
  if (!commentId || !newContent?.trim()) {
    return { success: false, error: "Comment ID and content are required" };
  }

  const lengthError = validateTextContent(newContent.trim(), MAX_COMMENT_LENGTH, "Comment");
  if (lengthError) {
    return { success: false, error: lengthError };
  }

  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    // Fetch current comment to verify ownership and get old content
    const { data: comment, error: fetchError } = await supabase
      .from("fragment_comments")
      .select("fragment_id, user_id, content")
      .eq("id", commentId)
      .single();

    if (fetchError) {
      return { success: false, error: "Comment not found" };
    }

    if (comment.user_id !== user.id) {
      return { success: false, error: "Not authorized to edit this comment" };
    }

    // Edit history is written by the database (track_comment_edit trigger)
    // when the content changes; users cannot insert history rows directly.

    // Update the comment
    const { error: updateError } = await supabase
      .from("fragment_comments")
      .update({
        content: newContent.trim(),
        is_edited: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", commentId);

    if (updateError) {
      console.error("Error editing comment:", updateError);
      return { success: false, error: "Failed to edit comment" };
    }

    const selfHarm = containsSelfHarm(newContent);
    if (selfHarm) {
      after(() => flagSelfHarm({ postId: comment.fragment_id, commentId }));
    }

    revalidatePath(`/post/${comment.fragment_id}`);

    return { success: true, showCrisisResources: selfHarm };
  } catch (error) {
    console.error("Error editing comment:", error);
    return { success: false, error: "Failed to edit comment" };
  }
}
