"use client";

import React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import type { ReactionSummary } from "@ostracon/shared/reactions";
import { commentCountLabel } from "@ostracon/shared/post-rules";
import { ReactionBar } from "@/components/ui/reaction-bar";
import { PostPeopleSheet } from "@/components/feed/post/post-people-sheet";
import { RepostShare } from "@/components/feed/post/repost-share";
import { REACTIONS_TAB, REPOSTS_TAB } from "@ostracon/shared/post-people";

/**
 * Under a post: a thin rule, the reaction bar (F.33: top three, your own,
 * and the add button; one line), then on its own line the comments as text
 * ("9 comments", a link to them, and Reply) or "Comments off", with the
 * repost and share buttons on the right (Feed.dc.html). A right-click or
 * long press on the bar opens Who reacted on its All tab.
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
  signedIn = true,
  repost,
  peopleTab: peopleTabProp,
  onPeopleTab,
  isSensitive = false,
  authorName = null,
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
  /** Signed out: no people sheet (the route needs a session). */
  signedIn?: boolean;
  /** Repost and share (signed in). */
  repost?: {
    canRepost: boolean;
    isOwn: boolean;
    reposted: boolean;
    /** How many reposted it: shown by the button, opening the Reposts tab. */
    count?: number;
    onRepostedChange?: (reposted: boolean) => void;
  };
  /** The people sheet's tab, when the card controls it (the menu's Who reacted). */
  peopleTab?: string | null;
  onPeopleTab?: (tab: string | null) => void;
  /** Sensitive: the picker offers Support and Relate only. */
  isSensitive?: boolean;
  /** The author's name for the picker's sensitive note; null when anonymous. */
  authorName?: string | null;
}) {
  const [ownPeopleTab, setOwnPeopleTab] = React.useState<string | null>(null);
  const peopleTab = onPeopleTab ? (peopleTabProp ?? null) : ownPeopleTab;
  const setPeopleTab = onPeopleTab ?? setOwnPeopleTab;
  const comments = commentCountLabel(commentCount);
  return (
    <div
      className={cn("flex flex-col gap-1 border-t border-rule pt-2.5", hidden && "pointer-events-none opacity-40")}
      aria-hidden={hidden || undefined}
    >
      <ReactionBar
        summary={reactions}
        allowed={reactionsAllowed}
        busy={busy}
        onReact={onReact}
        onPeople={signedIn ? () => setPeopleTab(REACTIONS_TAB) : undefined}
        isSensitive={isSensitive}
        authorName={authorName}
      />
      {variant === "page" && repost && (
        <div className="flex items-center">
          <RepostShare postId={postId} {...repost} onShowReposts={signedIn ? () => setPeopleTab(REPOSTS_TAB) : undefined} />
        </div>
      )}
      {variant === "feed" && (
        <div className="flex items-center gap-1 text-ui-xs text-pencil">
          {commentsAllowed || commentCount > 0 ? (
            <Link
              href={`/post/${postId}#comments`}
              className="tap-extend inline-flex min-h-8 items-center rounded-pill hover:text-ink"
            >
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
          {repost && (
            <RepostShare postId={postId} {...repost} onShowReposts={signedIn ? () => setPeopleTab(REPOSTS_TAB) : undefined} />
          )}
        </div>
      )}
      {signedIn && (
        // Portalled, but its clicks bubble through React to the post card.
        <div className="contents" onClick={(e) => e.stopPropagation()}>
          <PostPeopleSheet
            postId={postId}
            open={peopleTab !== null}
            onOpenChange={(o) => !o && setPeopleTab(null)}
            initialTab={peopleTab ?? REACTIONS_TAB}
          />
        </div>
      )}
    </div>
  );
}
