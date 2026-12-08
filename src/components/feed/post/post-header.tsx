import React, { useState } from "react";
import Link from "next/link";
import { User } from "@supabase/supabase-js";
import { blockUser } from "@/actions/block-actions";
import { muteUser } from "@/actions/mute-actions";
import ConfirmDialog from "@/components/ui/confirm-dialog";

import { formatTimestamp } from "@/lib/fragments";
import { ANONYMOUS_LABEL } from "@/lib/anonymous";
import UserAvatar from "@/components/ui/user-avatar";
import ReportButton from "@/components/report-button";
import {
  IconBan,
  IconClock,
  IconDotsVertical,
  IconMask,
  IconPencil,
  IconTrash,
  IconVolume3,
} from "@tabler/icons-react";

type PostHeaderProps = {
  authorId: string;
  currentUser: User | null;
  avatar_url: string;
  username: string;
  timestamp: string;
  isCurrentUserPost: boolean;
  showOptions: boolean;
  setShowOptions: (value: boolean) => void;
  postId: string;
  referenceOnly?: boolean;
  setShowDeleteConfirm?: (value: boolean) => void;
  /** Posted anonymously: no name, no profile link, no user actions. */
  anonymous?: boolean;
};

type PostOptionsProps = {
  postId: string;
  userId: string;
  currentUser: User | null;
  isCurrentUserPost: boolean;
  showOptions: boolean;
  setShowOptions: (value: boolean) => void;
  setShowDeleteConfirm?: (value: boolean) => void;
  anonymous?: boolean;
};

const PostOptions = React.memo(
  ({
    postId,
    userId,
    currentUser,
    isCurrentUserPost,
    showOptions,
    setShowOptions,
    setShowDeleteConfirm,
    anonymous,
  }: PostOptionsProps) => (
    <div className="shrink-0 flex flex-row-reverse items-center justify-end border-l border-dark dark:border-light/30 text-dark dark:text-light transition-all duration-300 ease-in-out">
      <button
        className={`cursor-pointer grid place-content-center w-6 opacity-50 hover:opacity-100 ${
          showOptions ? "-rotate-90" : ""
        } transition-all duration-300 ease-in-out`}
        onClick={() => setShowOptions(!showOptions)}
        aria-label="Post options"
      >
        <IconDotsVertical />
      </button>

      <div
        className={`flex gap-2 items-center ${
          showOptions ? "ml-1 pr-1 max-w-32" : "max-w-0"
        } overflow-hidden transition-all duration-500 ease-in-out`}
      >
        {isCurrentUserPost ? (
          <>
            <Link
              title="Edit Post"
              href={`/post/${postId}/edit`}
              className="grid place-content-center w-6 opacity-50 hover:opacity-100 transition-all duration-300 ease-in-out"
              aria-label="Edit post"
            >
              <IconPencil />
            </Link>

            {setShowDeleteConfirm && (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className={`grid place-content-center w-6 opacity-50 hover:opacity-100 transition-all duration-300 ease-in-out text-red-600 dark:text-red-500`}
                title="Delete Post"
                aria-label="Delete post"
              >
                <IconTrash />
              </button>
            )}
          </>
        ) : (
          currentUser && (
            <>
              {/* Flag Post Button */}
              <ReportButton
                type="post"
                targetId={postId}
                currentUser={currentUser}
                className="grid place-content-center w-6 opacity-50 hover:opacity-100 transition-all duration-300 ease-in-out"
              />

              {/* User actions: not for anonymous posts (report the post instead) */}
              {!anonymous && (
                <>
                  {/* Report User Button */}
                  <ReportButton
                    type="profile"
                    targetId={userId}
                    currentUser={currentUser}
                    className="grid place-content-center w-6 opacity-50 hover:opacity-100 transition-all duration-300 ease-in-out"
                  />

                  {/* Block User Button */}
                  <BlockUserButton userId={userId} />

                  {/* Mute User Button */}
                  <button
                    onClick={async () => {
                      await muteUser(userId);
                    }}
                    className="grid place-content-center w-6 opacity-50 hover:opacity-100 transition-all duration-300 ease-in-out"
                    title="Mute User"
                    aria-label="Mute user"
                  >
                    <IconVolume3 size={20} />
                  </button>
                </>
              )}
            </>
          )
        )}
      </div>
    </div>
  ),
);

function BlockUserButton({ userId }: { userId: string }) {
  const [showConfirm, setShowConfirm] = useState(false);

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        className="grid place-content-center w-6 opacity-50 hover:opacity-100 transition-all duration-300 ease-in-out text-red-600 dark:text-red-500"
        title="Block User"
        aria-label="Block user"
      >
        <IconBan size={20} />
      </button>
      <ConfirmDialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="Block User"
        description="Block this user? You will no longer see their content."
        confirmLabel="Block"
        variant="destructive"
        onConfirm={() => blockUser(userId)}
      />
    </>
  );
}

export const PostHeader = React.memo(
  ({
    avatar_url,
    username,
    timestamp,
    isCurrentUserPost,
    showOptions,
    setShowOptions,
    postId,
    authorId,
    currentUser,
    referenceOnly,
    setShowDeleteConfirm,
    anonymous,
  }: PostHeaderProps) => (
    <section className="flex justify-between items-center gap-2 text-dark dark:text-light transition-all duration-300 ease-in-out">
      {anonymous ? (
        <div
          className="h-10 w-10 shrink-0 grid place-content-center rounded-full bg-neutral-300 dark:bg-neutral-700 text-dark/70 dark:text-light/70"
          aria-hidden
        >
          <IconMask size={22} />
        </div>
      ) : (
        <UserAvatar avatar_url={avatar_url} username={username} />
      )}

      <div className="flex-grow inline-flex items-center gap-2 min-w-0">
        {anonymous ? (
          <>
            <h3 className="font-sans font-bold truncate">{ANONYMOUS_LABEL}</h3>
            {isCurrentUserPost && (
              <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-800 opacity-80">
                Yours · only you see this
              </span>
            )}
          </>
        ) : (
          <Link
            href={`/profile/${username}`}
            className="hover:opacity-65 transition-all duration-300 ease-in-out"
          >
            <h3 className="max-w-[150px] xs:max-w-[250px] sm:max-w-full font-sans font-bold truncate">
              @{username || ""}
            </h3>
          </Link>
        )}
      </div>

      <div
        className="shrink-0 flex gap-1 items-center text-dark dark:text-light opacity-30"
        title={formatTimestamp(timestamp).tooltip}
      >
        <IconClock size={18} strokeWidth={1.5} />
        <span className="font-sans text-sm font-bold">
          {formatTimestamp(timestamp).label}
        </span>
      </div>

      {!referenceOnly && (
        <PostOptions
          postId={postId}
          userId={authorId}
          currentUser={currentUser}
          isCurrentUserPost={isCurrentUserPost}
          showOptions={showOptions}
          setShowOptions={setShowOptions}
          setShowDeleteConfirm={setShowDeleteConfirm}
          anonymous={anonymous}
        />
      )}
    </section>
  ),
);
