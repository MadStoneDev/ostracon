"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  IconDots,
  IconFlag,
  IconHeart,
  IconHeartFilled,
  IconMask,
  IconArrowBackUp,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { formatTimestamp } from "@/lib/fragments";
import { ANONYMOUS_LABEL } from "@ostracon/shared/anonymous";
import { personName } from "@ostracon/shared/display-name";
import { deleteCommentConfirm } from "@ostracon/shared/post-rules";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import HtmlContent from "@/components/feed/html-content-renderer";
import { useMentionField } from "@/components/feed/mention-suggestions";
import CrisisResources from "@/components/crisis/crisis-resources";
import { deleteComment, editComment } from "@/utils/supabase/comment-actions";
import { toggleCommentReaction } from "@/actions/comment-reaction-actions";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { toast } from "@/hooks/use-toast";
import { removeCommunityCommentAction } from "@/actions/community-moderation-actions";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";

interface CommentItemProps {
  comment: { id: string };
  username: string;
  avatarUrl: string;
  content: string;
  timestamp: string;
  /** The post it's on (kept for callers; not needed to render). */
  postId?: string;
  isCurrentUserComment?: boolean;
  reactionCount?: number;
  userHasLiked?: boolean;
  isEdited?: boolean;
  /** "Anonymous · author": shown as Anonymous, with no profile link. */
  anonymousLabel?: string | null;
  /** Written by the post's author: gets the "author" tag. */
  isAuthor?: boolean;
  /** Optional display name ("Name · @handle"); never for anonymous comments. */
  displayName?: string | null;
  /** Shows a Reply button (top-level comments, when comments are open). */
  onReply?: () => void;
  /** A reply: a smaller avatar. */
  isReply?: boolean;
  /** The viewer moderates the post's community (its URL name): offer "Remove comment". */
  moderateCommunity?: string | null;
}

/**
 * One comment (PostDetail.dc.html): avatar, name, the "author" tag, time,
 * the text, and its like (a heart that fills coral). Edit and delete your
 * own; report anyone else's.
 */
export default function CommentItem({
  comment,
  username,
  avatarUrl,
  content,
  timestamp,
  isCurrentUserComment = false,
  reactionCount = 0,
  userHasLiked = false,
  isEdited = false,
  anonymousLabel = null,
  isAuthor = false,
  displayName = null,
  onReply,
  isReply = false,
  moderateCommunity = null,
}: CommentItemProps) {
  const router = useRouter();
  const [showCrisis, setShowCrisis] = useState(false);
  const [liked, setLiked] = useState(userHasLiked);
  const [count, setCount] = useState(reactionCount);
  const [liking, setLiking] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showModRemove, setShowModRemove] = useState(false);
  const [editContent, setEditContent] = useState(content);
  const editMention = useMentionField<HTMLTextAreaElement>(editContent, setEditContent);
  const [displayContent, setDisplayContent] = useState(content);
  const [isSaving, setIsSaving] = useState(false);
  const [edited, setEdited] = useState(isEdited);
  const [deleted, setDeleted] = useState(false);
  const pending = comment.id.startsWith("temp-");

  const handleToggleLike = async () => {
    if (liking || pending) return;
    const wasLiked = liked;
    setLiking(true);
    setLiked(!wasLiked);
    setCount((prev) => (wasLiked ? prev - 1 : prev + 1));
    const result = await toggleCommentReaction(comment.id);
    if (!result.success) {
      setLiked(wasLiked);
      setCount((prev) => (wasLiked ? prev + 1 : prev - 1));
    } else if (result.data) {
      // The server's answer (another tab, or a like already there).
      setLiked(result.data.liked);
      setCount(result.data.likeCount);
    }
    setLiking(false);
  };

  const handleSaveEdit = async () => {
    if (!editContent.trim() || editContent.trim() === displayContent) {
      setIsEditing(false);
      setEditContent(displayContent);
      return;
    }
    setIsSaving(true);
    const result = await editComment(comment.id, editContent);
    if (result.success) {
      setDisplayContent(editContent.trim());
      setEdited(true);
      setIsEditing(false);
      setShowCrisis(!!result.showCrisisResources);
    }
    setIsSaving(false);
  };

  if (deleted) return null;

  const name = anonymousLabel ? ANONYMOUS_LABEL : personName(displayName, username);
  const time = formatTimestamp(timestamp);
  const deleting = deleteCommentConfirm(isReply);

  return (
    <article
      id={pending ? undefined : `comment-${comment.id}`}
      className="flex scroll-mt-24 gap-2.5 rounded-card p-1"
      aria-label={`${isReply ? "Reply" : "Comment"} by ${name}`}
    >
      {anonymousLabel ? (
        <span
          aria-hidden="true"
          className={cn("mt-0.5 grid shrink-0 place-items-center rounded-full bg-ink text-paper", isReply ? "size-7" : "size-[34px]")}
        >
          <IconMask size={isReply ? 14 : 17} />
        </span>
      ) : (
        <Link href={`/profile/${username}`} tabIndex={-1} aria-hidden="true" className="mt-0.5 shrink-0">
          {/* 34px, replies 28px (PostDetail.dc.html), as in the app. */}
          <Avatar src={avatarUrl} name={username} size="sm" className={isReply ? "size-7" : "size-[34px]"} />
        </Link>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-ui-sm">
            {anonymousLabel ? (
              <strong className="font-semibold">{name}</strong>
            ) : (
              <Link href={`/profile/${username}`} className="font-semibold hover:text-coral-ink">
                {name}
              </Link>
            )}
            {isAuthor && <Chip className="h-5 px-2 text-[11px] font-semibold">author</Chip>}
            <span className="text-pencil">
              · <time dateTime={timestamp} title={time.tooltip}>{time.label}</time>
              {edited && " · edited"}
            </span>
          </p>

          {!pending && (
            <Menu>
              <MenuTrigger
                aria-label="Comment options"
                className="press -mr-1 -mt-2.5 grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink data-[state=open]:bg-sand"
              >
                <IconDots size={18} aria-hidden="true" />
              </MenuTrigger>
              <MenuContent align="end">
                {isCurrentUserComment ? (
                  <>
                    <MenuItem icon={<IconPencil />} onSelect={() => setIsEditing(true)}>
                      Edit
                    </MenuItem>
                    <MenuItem icon={<IconTrash />} danger onSelect={() => setShowDeleteConfirm(true)}>
                      Delete
                    </MenuItem>
                  </>
                ) : (
                  <>
                    <MenuItem icon={<IconFlag />} onSelect={() => router.push(`/comment/${comment.id}/report`)}>
                      Report comment
                    </MenuItem>
                    {moderateCommunity && (
                      <MenuItem icon={<IconTrash />} danger onSelect={() => setShowModRemove(true)}>
                        {COMMUNITY_MOD_TEXT.removeComment}
                      </MenuItem>
                    )}
                  </>
                )}
              </MenuContent>
            </Menu>
          )}
        </div>

        {isEditing ? (
          <div className="flex flex-col gap-2">
            <label>
              <span className="sr-only">Edit your comment</span>
              <div className="relative">
                <Textarea
                  {...editMention.fieldProps}
                  onKeyDown={(e) => void editMention.onKeyDown(e)}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  rows={3}
                  autoFocus
                />
                {editMention.list}
              </div>
            </label>
            <div className="flex gap-2">
              <Button size="sm" onClick={handleSaveEdit} loading={isSaving}>
                Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIsEditing(false);
                  setEditContent(displayContent);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-ui-lg leading-normal">
            <HtmlContent
              postId={`comment-${comment.id}`}
              content={displayContent}
              truncate={false}
              isExpanded={true}
              maxLines={0}
            />
          </div>
        )}

        {showCrisis && (
          <CrisisResources context="comment" className="mt-2" onDismiss={() => setShowCrisis(false)} />
        )}

        <div className="flex items-center gap-3.5 text-ui-sm text-pencil">
          <button
            type="button"
            onClick={handleToggleLike}
            disabled={pending}
            aria-pressed={liked}
            aria-label={`Like, ${count}${liked ? ", you liked this" : ""}`}
            className={cn(
              "press-reaction tap-extend inline-flex min-h-8 items-center gap-1 rounded-pill disabled:opacity-50",
              liked ? "text-coral-ink" : "hover:text-ink",
            )}
          >
            {liked ? (
              <IconHeartFilled size={16} className="text-coral" aria-hidden="true" />
            ) : (
              <IconHeart size={16} aria-hidden="true" />
            )}
            {count > 0 && (
              <span className="tabular-nums" aria-hidden="true">
                {count}
              </span>
            )}
          </button>
          {onReply && !pending && (
            <button
              type="button"
              onClick={onReply}
              aria-label={`Reply to ${name}`}
              className="press tap-extend inline-flex min-h-8 items-center gap-1 rounded-pill font-medium hover:text-ink"
            >
              <IconArrowBackUp size={16} aria-hidden="true" />
              Reply
            </button>
          )}
        </div>
      </div>

      {moderateCommunity && (
        <ConfirmDialog
          open={showModRemove}
          onOpenChange={setShowModRemove}
          title={COMMUNITY_MOD_TEXT.removeCommentConfirm.title}
          description={COMMUNITY_MOD_TEXT.removeCommentConfirm.body}
          confirmLabel={COMMUNITY_MOD_TEXT.removeCommentConfirm.confirm}
          variant="destructive"
          onConfirm={async () => {
            const result = await removeCommunityCommentAction(moderateCommunity, comment.id);
            if (result.success) setDeleted(true);
            toast({ title: result.success ? COMMUNITY_MOD_TEXT.removeCommentConfirm.done : result.error || "Couldn't remove it" });
          }}
        />
      )}
      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={deleting.title}
        description={deleting.body}
        confirmLabel={deleting.confirm}
        variant="destructive"
        onConfirm={async () => {
          const result = await deleteComment(comment.id);
          if (result.success) setDeleted(true);
        }}
      />
    </article>
  );
}
