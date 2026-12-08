"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import CommentItem from "./comment-item";
import { useRouter } from "next/navigation";
import { addComment } from "@/utils/supabase/comment-actions";
import { ANONYMOUS_AUTHOR_LABEL, anonymousCommentLabel } from "@/lib/anonymous";

interface Comment {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  fragment_id: string;
  is_edited?: boolean;
  reaction_count?: number;
  user_has_liked?: boolean;
  /** The viewer wrote it (also as "Anonymous · author"). */
  is_own?: boolean;
  /** "Anonymous · author": the anonymous post's author. */
  anonymous_label?: string | null;
  user?: {
    username: string;
    avatar_url?: string;
  };
  users?: {
    username: string;
    avatar_url?: string;
  };
}

export default function PostComments({
  postId,
  initialComments = [],
  currentUser = null,
  commentsOpen = true,
  viewerIsAnonymousAuthor = false,
}: {
  postId: string;
  initialComments?: Comment[];
  currentUser?: any;
  /** Off: no new comments; the existing ones still show. */
  commentsOpen?: boolean;
  /** The viewer wrote this anonymous post: their comments show as "Anonymous · author". */
  viewerIsAnonymousAuthor?: boolean;
}) {
  const supabase = createClient();
  const router = useRouter();
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [newComment, setNewComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Set up real-time subscription for new comments
  useEffect(() => {
    // Only set up subscription if we're client-side
    const commentsSubscription = supabase
      .channel("comments-channel")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "fragment_comments",
          filter: `fragment_id=eq.${postId}`,
        },
        async (payload) => {
          try {
            // First fetch the comment data
            const newCommentData = payload.new;

            // The anonymous post's author: no profile to look up.
            const anonymousLabel = anonymousCommentLabel(newCommentData.user_id);
            const { data: userData } = anonymousLabel
              ? { data: { username: anonymousLabel, avatar_url: "" } }
              : await supabase
                  .from("profiles")
                  .select("username, avatar_url")
                  .eq("id", newCommentData.user_id)
                  .single();

            // Add the new comment to the top of the list
            const newComment: Comment = {
              id: newCommentData.id,
              content: newCommentData.content,
              created_at: newCommentData.created_at,
              user_id: newCommentData.user_id,
              fragment_id: newCommentData.fragment_id,
              anonymous_label: anonymousLabel,
              is_own:
                newCommentData.user_id === currentUser?.id ||
                (!!anonymousLabel && viewerIsAnonymousAuthor),
              users: {
                username: userData?.username || "Unknown",
                avatar_url: userData?.avatar_url || "",
              },
            };

            // Check if this comment already exists in the list (to avoid duplicates)
            const exists = comments.some(
              (comment) => comment.id === newComment.id,
            );
            if (!exists) {
              setComments((prevComments) => [newComment, ...prevComments]);
            }
          } catch {
            // Error handled silently
          }
        },
      )
      .subscribe();

    // Clean up subscription on unmount
    return () => {
      supabase.removeChannel(commentsSubscription);
    };
  }, [postId, supabase, comments, currentUser?.id, viewerIsAnonymousAuthor]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!newComment.trim() || isSubmitting) return;

    if (!currentUser) {
      // Redirect to login if not authenticated
      return router.push("/login");
    }

    setIsSubmitting(true);

    try {
      // Create FormData for server action
      const formData = new FormData();
      formData.append("postId", postId);
      formData.append("content", newComment);

      // Through the server (direct inserts are refused since migration 006).
      const result = await addComment(formData);
      if (!result.success) throw new Error(result.error);

      // Optimistically add the comment to the UI
      // The real-time subscription will eventually update this
      const optimisticComment: Comment = {
        id: `temp-${Date.now()}`,
        fragment_id: postId,
        user_id: currentUser.id,
        content: newComment,
        created_at: new Date().toISOString(),
        is_own: true,
        // On their own anonymous post the author comments as "Anonymous · author".
        anonymous_label: viewerIsAnonymousAuthor ? ANONYMOUS_AUTHOR_LABEL : null,
        users: viewerIsAnonymousAuthor
          ? { username: ANONYMOUS_AUTHOR_LABEL, avatar_url: "" }
          : {
              username: currentUser.username || "You",
              avatar_url: currentUser.avatar_url || "",
            },
      };

      setComments((prevComments) => [optimisticComment, ...prevComments]);
      setNewComment("");
    } catch {
      setError("Failed to post comment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-bold mb-4">Comments ({comments.length})</h3>

      {!commentsOpen && (
        <p className="text-sm text-dark/60 dark:text-light/60 -mt-2">
          The author turned comments off for this post.
          {comments.length > 0 ? " Earlier comments are still shown." : ""}
        </p>
      )}

      {comments.length === 0 ? (
        commentsOpen ? (
          <div className="text-center text-dark/50 dark:text-light/50 my-8 p-4">
            No comments yet. Be the first to comment!
          </div>
        ) : null
      ) : (
        comments.map((comment) => (
          <CommentItem
            key={comment.id}
            comment={comment}
            username={comment.users?.username || "Anonymous"}
            avatarUrl={comment.users?.avatar_url || ""}
            content={comment.content}
            timestamp={comment.created_at}
            postId={postId}
            anonymousLabel={comment.anonymous_label ?? null}
            isCurrentUserComment={comment.is_own ?? currentUser?.id === comment.user_id}
            reactionCount={comment.reaction_count || 0}
            userHasLiked={comment.user_has_liked || false}
            isEdited={comment.is_edited || false}
          />
        ))
      )}
    </div>
  );
}
