import { router } from "expo-router";
import { canModerateCommunity, communityAdmin } from "@/api/community-admin";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { friendlyError } from "@/api/http";
import { block, mute } from "@/api/people";
import { postsApi, type FeedPost } from "@/api/posts";
import { canActOnAuthor } from "@/lib/post-view";
import { useAccounts } from "@/state/accounts";
import {
  IconBan,
  IconBookmark,
  IconBookmarkFilled,
  IconFlag,
  IconFolderPlus,
  IconPencil,
  IconPin,
  IconPinnedOff,
  IconTrash,
  IconUserExclamation,
  IconUsersGroup,
  IconVolume3,
} from "./icons";
import { CollectionSheet } from "./CollectionSheet";
import { useToast } from "./toast";
import { pinsApi } from "@/api/plus";
import { useEntitlements } from "@/hooks/useEntitlements";
import { canUse } from "@/lib/entitlements";
import { pinnedKey, withPin } from "@/lib/pins";
import { viewCache } from "@/state/cache";
import { COLLECTIONS_COPY } from "@ostracon/shared/collections";
import type { FeedView } from "@ostracon/shared/feed-refresh";
import { PIN_COPY } from "@ostracon/shared/plus-perks";
import { ActionMenu, type MenuItem } from "./ui";
import { personName } from "@ostracon/shared/display-name";
import { DELETE_POST_CONFIRM, blockConfirm, isArchived, mutedToast, savedToast } from "@ostracon/shared/post-rules";

/**
 * "…" on a post (the web's order and icons): Save / Saved, Who reacted
 * (the people sheet), then Edit and Delete for your own post, or Report
 * post, Report, Mute and Block its author (not for anonymous posts), and
 * Remove from community for the community's moderators (F.28). Ostracon+
 * supporters also get Add to collection, and Pin to profile on their own
 * public posts (G.2). A post whose community was deleted can't be edited.
 * Repost and share are buttons on the card.
 */
export function PostMenu({
  post,
  open,
  onClose,
  onRemoved,
  onAuthorHidden,
  onWhoReacted,
}: {
  post: FeedPost;
  open: boolean;
  onClose: () => void;
  onRemoved?: () => void;
  onAuthorHidden?: (authorId: string) => void;
  /** Opens the people sheet. */
  onWhoReacted?: () => void;
}) {
  const { api, supabase, current } = useAccounts();
  const toast = useToast();
  const [saved, setSaved] = useState<boolean | null>(null);
  const userId = current?.userId ?? null;

  // Ostracon+ (G.2): these only decide what's offered; the server checks.
  const entitlements = useEntitlements();
  const canCollect = canUse(entitlements, "collections");
  const canPin = canUse(entitlements, "pins") && post.isOwn && !post.isAnonymous && post.visibility === "public";
  const [collecting, setCollecting] = useState(false);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (!open || !supabase || !userId || !canPin) return;
    let live = true;
    supabase
      .from("pinned_posts")
      .select("fragment_id")
      .eq("user_id", userId)
      .eq("fragment_id", post.id)
      .maybeSingle()
      .then(({ data }) => live && setPinned(!!data));
    return () => {
      live = false;
    };
  }, [open, supabase, userId, post.id, canPin]);

  // You run the post's community: "Remove from community" (F.28). Read when the menu opens.
  const [moderates, setModerates] = useState(false);
  const communityId = post.community?.id ?? null;
  useEffect(() => {
    if (!open || !supabase || !userId || !communityId || post.isOwn) return;
    let live = true;
    canModerateCommunity(supabase, communityId, userId).then((ok) => live && setModerates(ok));
    return () => {
      live = false;
    };
  }, [open, supabase, userId, communityId, post.isOwn]);

  // Whether it's saved: read when the menu opens (your own rows only, RLS).
  useEffect(() => {
    if (!open || !supabase || !userId) return;
    let live = true;
    supabase
      .from("saved_fragments")
      .select("fragment_id")
      .eq("user_id", userId)
      .eq("fragment_id", post.id)
      .maybeSingle()
      .then(({ data }) => live && setSaved(!!data));
    return () => {
      live = false;
    };
  }, [open, supabase, userId, post.id]);

  if (!current || !supabase) return null;
  const author = post.author;
  const who = author?.username ? personName(author.displayName, author.username) : "them";

  async function toggleSave() {
    const next = !saved;
    setSaved(next);
    try {
      const r = next ? await postsApi.save(api, post.id) : await postsApi.unsave(api, post.id);
      setSaved(r.saved);
      toast(savedToast(r.saved));
    } catch (e) {
      setSaved(!next);
      toast(friendlyError(e));
    }
  }

  async function togglePin() {
    if (!userId) return;
    const next = !pinned;
    try {
      await (next ? pinsApi.pin(api, post.id) : pinsApi.unpin(api, post.id));
      setPinned(next);
      viewCache.update<FeedView<FeedPost>>(userId, pinnedKey(userId), (v) => (v ? withPin(v, post, next) : v));
      toast(next ? PIN_COPY.pinned : PIN_COPY.unpinned);
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const items: MenuItem[] = [
    { label: saved ? "Saved" : "Save", icon: saved ? IconBookmarkFilled : IconBookmark, onPress: () => void toggleSave() },
  ];
  if (canCollect) items.push({ label: COLLECTIONS_COPY.add, icon: IconFolderPlus, onPress: () => setCollecting(true) });
  if (onWhoReacted) items.push({ label: "Who reacted", icon: IconUsersGroup, onPress: onWhoReacted });

  if (post.isOwn) {
    if (canPin) {
      items.push({ label: pinned ? PIN_COPY.unpin : PIN_COPY.pin, icon: pinned ? IconPinnedOff : IconPin, onPress: () => void togglePin() });
    }
    if (!isArchived(post.visibility)) {
      items.push({
        label: "Edit",
        icon: IconPencil,
        onPress: () => router.push({ pathname: "/write", params: { edit: post.id } }),
      });
    }
    items.push(
      {
        label: "Delete",
        icon: IconTrash,
        destructive: true,
        onPress: () =>
          Alert.alert(DELETE_POST_CONFIRM.title, DELETE_POST_CONFIRM.body, [
            { text: "Cancel", style: "cancel" },
            {
              text: DELETE_POST_CONFIRM.confirm,
              style: "destructive",
              onPress: async () => {
                try {
                  await postsApi.remove(api, post.id);
                  toast(DELETE_POST_CONFIRM.done);
                  onRemoved?.();
                } catch (e) {
                  toast(friendlyError(e));
                }
              },
            },
          ]),
      },
    );
  } else {
    items.push({
      label: "Report post",
      icon: IconFlag,
      onPress: () => router.push({ pathname: "/report", params: { type: "post", targetId: post.id } }),
    });
    if (moderates && post.community) {
      const community = post.community;
      const text = COMMUNITY_MOD_TEXT.removePostConfirm;
      items.push({
        label: COMMUNITY_MOD_TEXT.removeFromCommunity,
        icon: IconTrash,
        destructive: true,
        onPress: () =>
          Alert.alert(text.title, text.body, [
            { text: "Cancel", style: "cancel" },
            {
              text: text.confirm,
              style: "destructive",
              onPress: async () => {
                try {
                  await communityAdmin.removePost(api, community.name, post.id);
                  toast(text.done);
                  onRemoved?.();
                } catch (e) {
                  toast(friendlyError(e));
                }
              },
            },
          ]),
      });
    }
    if (author && canActOnAuthor(author.id, current.userId)) {
      const confirm = blockConfirm(who);
      items.push(
        {
          label: `Report ${who}`,
          icon: IconUserExclamation,
          onPress: () => router.push({ pathname: "/report", params: { type: "user", targetId: author.id, label: who } }),
        },
        {
          label: `Mute ${who}`,
          icon: IconVolume3,
          detail: "Hide their posts. They won't know.",
          onPress: async () => {
            try {
              await mute(api, author.id);
              toast(mutedToast(who));
              onAuthorHidden?.(author.id);
            } catch (e) {
              toast(friendlyError(e));
            }
          },
        },
        {
          label: `Block ${who}`,
          icon: IconBan,
          destructive: true,
          detail: "They can't see your posts or message you.",
          onPress: () =>
            Alert.alert(confirm.title, confirm.body, [
              { text: "Cancel", style: "cancel" },
              {
                text: confirm.confirm,
                style: "destructive",
                onPress: async () => {
                  try {
                    await block(api, author.id);
                    toast(confirm.done);
                    onAuthorHidden?.(author.id);
                  } catch (e) {
                    toast(friendlyError(e));
                  }
                },
              },
            ]),
        },
      );
    }
  }
  return (
    <>
      <ActionMenu open={open} onClose={onClose} items={items} />
      {canCollect ? <CollectionSheet postId={post.id} open={collecting} onClose={() => setCollecting(false)} onSaved={() => setSaved(true)} /> : null}
    </>
  );
}
