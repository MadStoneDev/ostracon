"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  IconBan,
  IconBookmark,
  IconBookmarkFilled,
  IconDots,
  IconFlag,
  IconPencil,
  IconRepeat,
  IconTrash,
  IconUserExclamation,
  IconUsersGroup,
  IconVolume3,
} from "@tabler/icons-react";

import { blockUser } from "@/actions/block-actions";
import { muteUser } from "@/actions/mute-actions";
import { toast } from "@/hooks/use-toast";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import ReportButton from "@/components/report-button";
import { personName } from "@ostracon/shared/display-name";

/**
 * A post's "more" menu: save, repost and who reacted; edit and delete for
 * your own posts; report the post, and report, mute or block its author
 * (not for anonymous posts: report the post instead).
 */
export function PostMenu({
  postId,
  authorId,
  username,
  displayName = null,
  currentUser,
  isOwn,
  anonymous,
  isSaved,
  onToggleSave,
  reposted,
  onRepost,
  onDelete,
}: {
  postId: string;
  authorId: string;
  username: string;
  /** The author's display name, for the menu's labels (one name). */
  displayName?: string | null;
  currentUser: User | null;
  isOwn: boolean;
  anonymous: boolean;
  isSaved: boolean;
  onToggleSave?: () => void;
  reposted: boolean;
  onRepost?: () => void;
  /** Asks to delete (the card confirms). */
  onDelete?: () => void;
}) {
  const who = personName(displayName, username);
  const router = useRouter();
  const [reportPost, setReportPost] = useState(false);
  const [reportUser, setReportUser] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);

  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label="Post options"
          className="press -mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink data-[state=open]:bg-sand"
        >
          <IconDots size={20} aria-hidden="true" />
        </MenuTrigger>
        <MenuContent align="end">
          {onToggleSave && (
            <MenuItem icon={isSaved ? <IconBookmarkFilled /> : <IconBookmark />} onSelect={onToggleSave}>
              {isSaved ? "Saved" : "Save"}
            </MenuItem>
          )}
          {onRepost && (
            <MenuItem icon={<IconRepeat />} onSelect={onRepost}>
              {reposted ? "Undo repost" : "Repost"}
            </MenuItem>
          )}
          <MenuItem icon={<IconUsersGroup />} onSelect={() => router.push(`/post/${postId}/likes`)}>
            Who reacted
          </MenuItem>

          {isOwn ? (
            <>
              <MenuSeparator />
              <MenuItem icon={<IconPencil />} onSelect={() => router.push(`/post/${postId}/edit`)}>
                Edit
              </MenuItem>
              {onDelete && (
                <MenuItem icon={<IconTrash />} danger onSelect={onDelete}>
                  Delete
                </MenuItem>
              )}
            </>
          ) : (
            currentUser && (
              <>
                <MenuSeparator />
                <MenuItem icon={<IconFlag />} onSelect={() => setReportPost(true)}>
                  Report post
                </MenuItem>
                {!anonymous && authorId && (
                  <>
                    <MenuItem icon={<IconUserExclamation />} onSelect={() => setReportUser(true)}>
                      Report {who}
                    </MenuItem>
                    <MenuItem
                      icon={<IconVolume3 />}
                      onSelect={async () => {
                        const result = await muteUser(authorId);
                        toast({
                          title: result.success ? `Muted ${who}` : "Couldn't mute them",
                        });
                      }}
                    >
                      Mute {who}
                    </MenuItem>
                    <MenuItem icon={<IconBan />} danger onSelect={() => setConfirmBlock(true)}>
                      Block {who}
                    </MenuItem>
                  </>
                )}
              </>
            )
          )}
        </MenuContent>
      </Menu>

      {currentUser && !isOwn && (
        <>
          <ReportButton
            type="post"
            targetId={postId}
            currentUser={currentUser}
            open={reportPost}
            onOpenChange={setReportPost}
            hideTrigger
          />
          {!anonymous && authorId && (
            <>
              <ReportButton
                type="profile"
                targetId={authorId}
                currentUser={currentUser}
                open={reportUser}
                onOpenChange={setReportUser}
                hideTrigger
              />
              <ConfirmDialog
                open={confirmBlock}
                onOpenChange={setConfirmBlock}
                title={`Block ${who}?`}
                description="You won't see each other's posts, and they can't message you."
                confirmLabel="Block"
                variant="destructive"
                onConfirm={() => blockUser(authorId)}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
