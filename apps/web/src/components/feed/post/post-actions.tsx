import React from "react";
import Link from "next/link";
import { IconMessage, IconMessageFilled } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import type { ReactionSummary } from "@ostracon/shared/reactions";
import { ReactionBar } from "@/components/ui/reaction-bar";

/**
 * Under a post: the reaction set (compact in the feed, labelled pills on
 * the post page), then the comment count (a link to the comments) and
 * Reply, or "Comments off".
 */
export function PostActions({
  postId,
  reactions,
  reactionsAllowed,
  busy,
  onReact,
  commentsAllowed,
  commentCount,
  hasCommented,
  onReply,
  variant = "feed",
  hidden = false,
}: {
  postId: string;
  reactions: ReactionSummary;
  reactionsAllowed: boolean;
  busy: boolean;
  onReact: (key: string) => Promise<void>;
  commentsAllowed: boolean;
  commentCount: number;
  hasCommented: boolean;
  /** Opens the quick reply (feed only). */
  onReply?: () => void;
  variant?: "feed" | "page";
  /** NSFW and still blurred: reactions wait until it's shown. */
  hidden?: boolean;
}) {
  const CommentGlyph = hasCommented ? IconMessageFilled : IconMessage;
  const comments = `${commentCount} ${commentCount === 1 ? "comment" : "comments"}`;
  return (
    <div className={cn("flex flex-col gap-1", hidden && "pointer-events-none opacity-40")} aria-hidden={hidden || undefined}>
      <ReactionBar
        summary={reactions}
        allowed={reactionsAllowed}
        busy={busy}
        onReact={onReact}
        variant={variant === "page" ? "full" : "compact"}
        className={variant === "feed" ? "-ml-[9px]" : undefined}
      />
      {variant === "feed" && (
        <div className="flex items-center gap-1 text-ui-xs text-pencil">
          {commentsAllowed || commentCount > 0 ? (
            <Link
              href={`/post/${postId}#comments`}
              className="tap-extend -ml-1 inline-flex min-h-8 items-center gap-1.5 rounded-pill px-1 hover:text-ink"
            >
              <CommentGlyph size={16} aria-hidden="true" />
              {comments}
              {hasCommented && <span className="sr-only">, including yours</span>}
            </Link>
          ) : null}
          {commentsAllowed ? (
            onReply && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onReply}
                  className="tap-extend inline-flex min-h-8 items-center rounded-pill px-1 hover:text-ink"
                >
                  Reply
                </button>
              </>
            )
          ) : (
            <span className="min-h-8 inline-flex items-center">
              {commentCount > 0 && <span aria-hidden="true" className="mr-1">·</span>}
              Comments off
            </span>
          )}
        </div>
      )}
    </div>
  );
}
