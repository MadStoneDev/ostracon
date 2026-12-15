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
import { POST_OPTIONS_LABEL, blockConfirm, mutedToast } from "@ostracon/shared/post-rules";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";

/**
 * A post's "more" menu: save and who reacted (repost and share are
 * buttons on the card, F.23); edit and delete for
 * your own posts; report the post (/post/:id/flag: the one post report,
 * with the shared reasons, as the app's), and report, mute or block its
 * author (not for anonymous posts: report the post instead).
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
  onDelete,
  onWhoReacted,
  onRemoveFromCommunity,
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
  /** Asks to delete (the card confirms). */
  onDelete?: () => void;
  /** Opens the people sheet (as a long press on a reaction does). */
  onWhoReacted?: () => void;
  /** The viewer moderates the post's community: asks to remove it (the card confirms). */
  onRemoveFromCommunity?: () => void;
}) {
  const who = personName(displayName, username);
  const blocking = blockConfirm(who);
  const router = useRouter();
  const [reportUser, setReportUser] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);

  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label={POST_OPTIONS_LABEL}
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
          <MenuItem
            icon={<IconUsersGroup />}
            onSelect={() => (onWhoReacted ? onWhoReacted() : router.push(`/post/${postId}/likes`))}
          >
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
                <MenuItem icon={<IconFlag />} onSelect={() => router.push(`/post/${postId}/flag`)}>
                  Report post
                </MenuItem>
                {onRemoveFromCommunity && (
                  <MenuItem icon={<IconTrash />} danger onSelect={onRemoveFromCommunity}>
                    {COMMUNITY_MOD_TEXT.removeFromCommunity}
                  </MenuItem>
                )}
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
                          title: result.success ? mutedToast(who) : "Couldn't mute them",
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
                title={blocking.title}
                description={blocking.body}
                confirmLabel={blocking.confirm}
                variant="destructive"
                onConfirm={async () => {
                  const result = await blockUser(authorId);
                  toast({ title: result.success ? blocking.done : "Couldn't block them" });
                }}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
