"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { IconMask, IconX } from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/client";
import { addComment } from "@/utils/supabase/comment-actions";
import { plainTextToHtml } from "@ostracon/shared/plain-text";
import { ANONYMOUS_AUTHOR_LABEL, anonymousCommentLabel } from "@ostracon/shared/anonymous";
import { threadComments } from "@ostracon/shared/comment-threads";
import { NO_COMMENTS_YET, commentsOffNote } from "@ostracon/shared/post-rules";
import { Avatar } from "@/components/ui/avatar";
import CrisisResources from "@/components/crisis/crisis-resources";
import { replyAsLabel, useCurrentAccount } from "@/components/account/current-account";
import { SendButton } from "@/components/ui/send-button";
import CommentItem from "./comment-item";
import { personName } from "@ostracon/shared/display-name";
import { useMentionField } from "@/components/feed/mention-suggestions";

interface Comment {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  fragment_id: string;
  /** A reply (one level): the top-level comment it answers. */
  parent_id?: string | null;
  is_edited?: boolean;
  reaction_count?: number;
  user_has_liked?: boolean;
  /** The viewer wrote it (also as "Anonymous · author"). */
  is_own?: boolean;
  /** "Anonymous · author": the anonymous post's author. */
  anonymous_label?: string | null;
  users?: {
    username: string;
    display_name?: string | null;
    avatar_url?: string;
  };
}

/** Who the reply box is addressed to. */
type ReplyTarget = { id: string; label: string };

/**
 * A post's comments (PostDetail.dc.html): "N comments", each with its
 * likes and an "author" tag on the post author's own, and the reply box
 * pinned to the bottom showing who you're replying as.
 */
export default function PostComments({
  postId,
  postAuthorId,
  initialComments = [],
  currentUser = null,
  commentsOpen = true,
  viewerIsAnonymousAuthor = false,
  moderateCommunity = null,
}: {
  postId: string;
  /** The post's author (the placeholder for anonymous posts). */
  postAuthorId: string;
  initialComments?: Comment[];
  currentUser?: User | null;
  /** Off: no new comments; the existing ones still show. */
  commentsOpen?: boolean;
  /** The viewer wrote this anonymous post: their comments show as "Anonymous · author". */
  viewerIsAnonymousAuthor?: boolean;
  /** The viewer moderates the post's community (its URL name). */
  moderateCommunity?: string | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { account } = useCurrentAccount();
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [newComment, setNewComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCrisis, setShowCrisis] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mention = useMentionField<HTMLInputElement>(newComment, setNewComment, "above", inputRef);

  // From a card's Reply (/post/:id#reply): the comment box, ready to type.
  useEffect(() => {
    if (window.location.hash !== "#reply") return;
    const box = inputRef.current;
    if (!box) return;
    box.scrollIntoView({ block: "center" });
    box.focus({ preventScroll: true });
  }, []);
  const threads = useMemo(() => threadComments(comments), [comments]);

  const startReply = (comment: Comment) => {
    const anonymous = comment.anonymous_label ?? null;
    setReplyTo({
      id: comment.id,
      label: anonymous ?? personName(comment.users?.display_name, comment.users?.username),
    });
    setError(null);
    // After the box re-renders with the "Replying to" line.
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  // New comments as they arrive.
  useEffect(() => {
    const channel = supabase
      .channel(`comments:${postId}`)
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
            const row = payload.new as Comment;
            // The anonymous post's author: no profile to look up.
            const anonymousLabel = anonymousCommentLabel(row.user_id);
            const { data: profile } = anonymousLabel
              ? { data: { username: anonymousLabel, avatar_url: "" } }
              : await supabase
                  .from("profiles")
                  .select("username, display_name, avatar_url")
                  .eq("id", row.user_id)
                  .single();
            const own =
              row.user_id === currentUser?.id || (!!anonymousLabel && viewerIsAnonymousAuthor);
            const incoming: Comment = {
              id: row.id,
              content: row.content,
              created_at: row.created_at,
              user_id: row.user_id,
              fragment_id: row.fragment_id,
              parent_id: row.parent_id ?? null,
              anonymous_label: anonymousLabel,
              is_own: own,
              users: {
                username: profile?.username || "Unknown",
                display_name: (profile as { display_name?: string | null } | null)?.display_name ?? null,
                avatar_url: profile?.avatar_url || "",
              },
            };
            setComments((prev) => {
              if (prev.some((c) => c.id === incoming.id)) return prev;
              // Our own comment: replace its optimistic copy.
              if (own) {
                const temp = prev.findIndex(
                  (c) => c.id.startsWith("temp-") && (c.parent_id ?? null) === (incoming.parent_id ?? null),
                );
                if (temp >= 0) {
                  const next = [...prev];
                  next[temp] = incoming;
                  return next;
                }
              }
              return [incoming, ...prev];
            });
          } catch {
            // A missed live update shows on the next load.
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [postId, supabase, currentUser?.id, viewerIsAnonymousAuthor]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || isSubmitting) return;
    if (!currentUser) {
      router.push("/auth");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const html = plainTextToHtml(newComment);
    try {
      const formData = new FormData();
      formData.append("postId", postId);
      formData.append("content", html);
      if (replyTo) formData.append("parentId", replyTo.id);
      // Through the server (direct inserts are refused since migration 006).
      const result = await addComment(formData);
      if (!result.success) throw new Error(result.error || "Couldn't post your comment");

      const optimistic: Comment = {
        id: `temp-${Date.now()}`,
        fragment_id: postId,
        parent_id: replyTo?.id ?? null,
        user_id: currentUser.id,
        content: html,
        created_at: new Date().toISOString(),
        is_own: true,
        // On their own anonymous post the author comments as "Anonymous · author".
        anonymous_label: viewerIsAnonymousAuthor ? ANONYMOUS_AUTHOR_LABEL : null,
        users: viewerIsAnonymousAuthor
          ? { username: ANONYMOUS_AUTHOR_LABEL, avatar_url: "" }
          : { username: account?.username || "You", avatar_url: account?.avatarUrl || "" },
      };
      setComments((prev) => (prev.some((c) => c.id === optimistic.id) ? prev : [optimistic, ...prev]));
      setNewComment("");
      setReplyTo(null);
      // Self-harm language: the comment is up; offer the crisis panel.
      if (result.showCrisisResources) setShowCrisis(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't post your comment. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const count = comments.length;

  const renderComment = (comment: Comment, isReply: boolean) => {
    const anonymous = comment.anonymous_label ?? null;
    return (
      <CommentItem
        comment={comment}
        username={comment.users?.username || "Anonymous"}
        displayName={anonymous ? null : (comment.users?.display_name ?? null)}
        avatarUrl={comment.users?.avatar_url || ""}
        content={comment.content}
        timestamp={comment.created_at}
        postId={postId}
        anonymousLabel={anonymous}
        isAuthor={!!anonymous || (!!postAuthorId && comment.user_id === postAuthorId)}
        isCurrentUserComment={comment.is_own ?? currentUser?.id === comment.user_id}
        reactionCount={comment.reaction_count || 0}
        userHasLiked={comment.user_has_liked || false}
        isEdited={comment.is_edited || false}
        isReply={isReply}
        moderateCommunity={moderateCommunity}
        // One level: replies are to top-level comments only.
        onReply={!isReply && commentsOpen && currentUser ? () => startReply(comment) : undefined}
      />
    );
  };
  const replyLabel = replyAsLabel(account?.username, viewerIsAnonymousAuthor);

  return (
    <section aria-labelledby="comments" className="flex flex-col gap-3.5">
      <h2 id="comments" className="mx-1 scroll-mt-24 text-label uppercase text-pencil">
        {count} {count === 1 ? "comment" : "comments"}
      </h2>

      {!commentsOpen && (
        <p className="mx-1 text-ui text-pencil">
          {commentsOffNote(count)}
        </p>
      )}

      {count === 0 && commentsOpen && (
        <p className="mx-1 py-4 font-reading text-body-sm text-pencil">
          {NO_COMMENTS_YET}
        </p>
      )}

      {count > 0 && (
        <ul className="flex flex-col gap-1">
          {threads.map(({ comment, replies }) => (
            <li key={comment.id}>
              {renderComment(comment, false)}
              {replies.length > 0 && (
                <ul
                  aria-label={`${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}
                  className="ml-5 mt-0.5 flex flex-col gap-0.5 border-l border-rule pl-3"
                >
                  {replies.map((reply) => (
                    <li key={reply.id}>{renderComment(reply, true)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      {showCrisis && (
        <CrisisResources context="comment" className="mt-1" onDismiss={() => setShowCrisis(false)} />
      )}

      {commentsOpen && currentUser && (
        <form
          onSubmit={handleSubmitComment}
          aria-label="Write a comment"
          id="reply"
          data-keyboard-dock
          className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 -mx-gutter mt-2 flex flex-col gap-1.5 border-t border-rule bg-sheet px-3 pb-3 pt-2.5 md:-mx-6 lg:bottom-0 lg:mx-0 lg:rounded-t-card-lg lg:border-x"
        >
          {replyTo && (
            <div className="flex items-center gap-2 px-1 text-ui-sm text-pencil">
              <span className="min-w-0 flex-1 truncate" aria-live="polite">
                Replying to <strong className="font-semibold text-ink">{replyTo.label}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label={`Cancel reply to ${replyTo.label}`}
                className="press tap-extend grid size-8 place-items-center rounded-full hover:bg-sand hover:text-ink"
              >
                <IconX size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2.5">
            {viewerIsAnonymousAuthor ? (
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper">
                <IconMask size={18} />
              </span>
            ) : (
              account && (
                <span title={`Commenting as @${account.username}`}>
                  <Avatar src={account.avatarUrl} name={account.username} size="md" className="size-9" />
                </span>
              )
            )}
            <label className="relative flex flex-1">
              <span className="sr-only">{replyTo ? `Reply to ${replyTo.label}` : "Comment"}</span>
              <input
                {...mention.fieldProps}
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                onKeyDown={(e) => {
                  if (mention.onKeyDown(e)) return;
                  if (e.key === "Escape" && replyTo) setReplyTo(null);
                }}
                placeholder={replyLabel}
                aria-invalid={!!error || undefined}
                aria-describedby={error ? "comment-error" : undefined}
                className="h-11 flex-1 rounded-pill border border-rule-strong bg-paper px-3.5 text-ui-lg text-ink placeholder:text-pencil/80 focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
              />
              {mention.list}
            </label>
            <SendButton
              disabled={!newComment.trim()}
              loading={isSubmitting}
              aria-label={
                (replyTo ? "Send reply" : "Send comment") +
                (viewerIsAnonymousAuthor
                  ? " as Anonymous · author"
                  : account
                    ? ` as @${account.username}`
                    : "")
              }
            />
          </div>
          {error && (
            <p id="comment-error" role="alert" className="px-1 text-ui-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
