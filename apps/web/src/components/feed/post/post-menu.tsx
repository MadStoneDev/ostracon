"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  IconBan,
  IconBookmark,
  IconBookmarkFilled,
  IconDots,
  IconFolderPlus,
  IconFlag,
  IconPencil,
  IconPin,
  IconPinnedOff,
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
import { POST_OPTIONS_LABEL, blockConfirm, isArchived, mutedToast } from "@ostracon/shared/post-rules";
import { PIN_COPY } from "@ostracon/shared/plus-perks";
import { COLLECTIONS_COPY } from "@ostracon/shared/collections";
import { notePinned, usePlusMenu } from "@/hooks/use-plus-menu";
import { CollectionSheet } from "@/components/saved/collection-sheet";
import { sendJson } from "@/lib/send-json";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";

/**
 * A post's "more" menu: save and who reacted (repost and share are
 * buttons on the card, F.23); edit and delete for
 * your own posts; report the post (/post/:id/flag: the one post report,
 * with the shared reasons, as the app's), and report, mute or block its
 * author (not for anonymous posts: report the post instead). Supporters
 * also get Add to collection, and Pin to profile on their own public posts
 * (G.1).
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
  onSaved,
  visibility = "public",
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
  /** Adding it to a collection saved it. */
  onSaved?: () => void;
  /** Only public posts can be pinned; an archived one can't be edited. */
  visibility?: string;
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
  const [collecting, setCollecting] = useState(false);
  const plus = usePlusMenu(currentUser?.id);
  const isPinned = plus.pinned.has(postId);
  const canPin = plus.supporter && isOwn && !anonymous && visibility === "public";

  const togglePin = async () => {
    const res = await sendJson(isPinned ? "DELETE" : "PUT", `/api/posts/${postId}/pin`);
    if (res.ok) {
      notePinned(postId, !isPinned);
      router.refresh();
    }
    toast({ title: res.ok ? (isPinned ? PIN_COPY.unpinned : PIN_COPY.pinned) : res.error });
  };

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
          {plus.supporter && onToggleSave && (
            <MenuItem icon={<IconFolderPlus />} onSelect={() => setCollecting(true)}>
              {COLLECTIONS_COPY.add}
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
              {canPin && (
                <MenuItem icon={isPinned ? <IconPinnedOff /> : <IconPin />} onSelect={togglePin}>
                  {isPinned ? PIN_COPY.unpin : PIN_COPY.pin}
                </MenuItem>
              )}
              {!isArchived(visibility) && (
                <MenuItem icon={<IconPencil />} onSelect={() => router.push(`/post/${postId}/edit`)}>
                  Edit
                </MenuItem>
              )}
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

      {plus.supporter && (
        <CollectionSheet postId={postId} open={collecting} onOpenChange={setCollecting} onSaved={onSaved} />
      )}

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
