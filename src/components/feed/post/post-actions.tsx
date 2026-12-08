import React from "react";
import Link from "next/link";

import {
  IconMessage,
  IconMessageFilled,
  IconMessageOff,
  IconMessagePlus,
  IconBookmark,
  IconBookmarkFilled,
  IconRepeat,
  IconUsersGroup,
} from "@tabler/icons-react";

import { REACTION_SETS, totalReactions, type ReactionSummary } from "@/lib/reactions";
import { ReactionIcon } from "@/components/feed/post/reaction-icon";

type PostState = {
  reactions: ReactionSummary;
  hasCommented: boolean;
  commentCount: number;
};

type PostActionsProps = {
  blurred: boolean;
  reactionsAllowed?: boolean;
  optimisticState: PostState;
  isPending: boolean;
  /** Tap a reaction: sets it, switches to it, or (if it's yours) removes it. */
  handleReact: (key: string) => Promise<void>;
  commentsAllowed?: boolean;
  setStartReply: (value: boolean) => void;
  startReply: boolean;
  postId: string;
  isLoading?: boolean;
  isSaved?: boolean;
  onToggleSave?: () => void;
  repostCount?: number;
  userReposted?: boolean;
  onRepost?: () => void;
};

export const PostActions = React.memo(
  ({
    blurred,
    reactionsAllowed,
    optimisticState,
    isPending,
    handleReact,
    commentsAllowed,
    setStartReply,
    startReply,
    postId,
    isLoading = false,
    isSaved = false,
    onToggleSave,
    repostCount = 0,
    userReposted = false,
    onRepost,
  }: PostActionsProps) => (
    <section className="flex flex-nowrap justify-between items-center">
      <article
        className={`relative ${
          blurred ? "px-1" : ""
        } transition-all duration-300 ease-in-out`}
      >
        {blurred && (
          <div
            className="absolute top-0 bottom-0 left-0 right-0 grid place-content-center z-10"
            style={{ backdropFilter: "blur(2.5px)" }}
          ></div>
        )}
        <div className="flex gap-3">
          <ReactionBar
            reactions={optimisticState.reactions}
            allowed={!!reactionsAllowed}
            busy={isPending || isLoading}
            onReact={handleReact}
          />

          {commentsAllowed ? (
            <button
              className={`transition-all duration-300 ease-in-out ${
                isLoading ? "opacity-70 pointer-events-none" : ""
              }`}
              onClick={() => setStartReply(!startReply)}
              disabled={isLoading}
              aria-label="Comment"
              title="Comment"
            >
              <IconMessagePlus size={24} strokeWidth={2} />
            </button>
          ) : (
            <div className="opacity-50 cursor-not-allowed">
              <IconMessageOff size={24} strokeWidth={2} />
            </div>
          )}

          {onRepost && (
            <button
              className={`transition-all duration-300 ease-in-out ${
                userReposted ? "text-green-500" : ""
              } ${isLoading ? "opacity-70 pointer-events-none" : ""}`}
              onClick={onRepost}
              disabled={isLoading}
              aria-label={userReposted ? "Undo repost" : "Repost"}
              title={userReposted ? "Undo repost" : "Repost"}
            >
              <IconRepeat size={24} strokeWidth={2} />
            </button>
          )}
        </div>
      </article>

      <article className="flex gap-3 text-dark dark:text-light">
        <div
          className={`${
            blurred ? "px-1" : ""
          } relative flex gap-3 transition-all duration-300 ease-in-out`}
        >
          {blurred && (
            <div
              className="absolute top-0 bottom-0 left-0 right-0 grid place-content-center z-10"
              style={{ backdropFilter: "blur(2px)" }}
            ></div>
          )}

          <Link
            href={`/post/${postId}/likes`}
            className="flex items-center gap-1 opacity-30 hover:opacity-100 transition-all duration-300 ease-in-out"
            aria-label="Who reacted"
            title="Who reacted"
          >
            <IconUsersGroup size={20} strokeWidth={2.5} />
            <span className="font-sans text-sm font-bold">
              {isLoading ? "..." : totalReactions(optimisticState.reactions)}
            </span>
          </Link>

          <Link
            href={`/post/${postId}`}
            className="flex items-center gap-1 opacity-30 hover:opacity-100 transition-all duration-300 ease-in-out"
          >
            {optimisticState.hasCommented ? (
              <IconMessageFilled size={20} strokeWidth={2.5} />
            ) : (
              <IconMessage size={20} strokeWidth={2.5} />
            )}
            <span className="font-sans text-sm font-bold">
              {isLoading ? "..." : optimisticState.commentCount}
            </span>
          </Link>

          {repostCount > 0 && (
            <div className="flex items-center gap-1 opacity-30">
              <IconRepeat size={20} strokeWidth={2.5} />
              <span className="font-sans text-sm font-bold">{repostCount}</span>
            </div>
          )}
        </div>

        {onToggleSave && (
          <button
            onClick={onToggleSave}
            className="opacity-30 hover:opacity-100 transition-all duration-300 ease-in-out"
            aria-label={isSaved ? "Unsave" : "Save"}
            title={isSaved ? "Unsave" : "Save"}
          >
            {isSaved ? (
              <IconBookmarkFilled size={20} strokeWidth={2.5} />
            ) : (
              <IconBookmark size={20} strokeWidth={2.5} />
            )}
          </button>
        )}
      </article>
    </section>
  ),
);

PostActions.displayName = "PostActions";

/**
 * The post's reaction set: four Tabler icons with a count each. The viewer's
 * reaction is highlighted; with reactions off, counts show but can't be
 * tapped (removing your own still works).
 */
function ReactionBar({
  reactions,
  allowed,
  busy,
  onReact,
}: {
  reactions: ReactionSummary;
  allowed: boolean;
  busy: boolean;
  onReact: (key: string) => Promise<void>;
}) {
  const set = REACTION_SETS[reactions.set];
  return (
    <div
      role="group"
      aria-label={`${set.name} reactions`}
      className={`flex items-center gap-2 ${busy ? "opacity-70" : ""}`}
    >
      {set.reactions.map((r) => {
        const mine = reactions.viewerReaction === r.key;
        const count = reactions.counts[r.key] ?? 0;
        const canTap = !busy && (allowed || mine);
        return (
          <button
            key={r.key}
            type="button"
            onClick={() => canTap && onReact(r.key)}
            disabled={!canTap}
            aria-pressed={mine}
            aria-label={`${r.label}${count ? ` (${count})` : ""}${mine ? ", your reaction" : ""}`}
            title={mine ? `${r.label} (tap to remove)` : r.label}
            className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 transition-all duration-300 ease-in-out ${
              mine
                ? "bg-primary/15 text-primary"
                : allowed
                  ? "hover:bg-dark/5 dark:hover:bg-light/10"
                  : "opacity-50 cursor-not-allowed"
            }`}
          >
            <ReactionIcon icon={r.icon} active={mine} size={20} />
            <span className="font-sans text-xs font-bold tabular-nums">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
