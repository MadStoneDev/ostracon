import { router } from "expo-router";
import { Alert, Share } from "react-native";
import { friendlyError } from "@/api/http";
import { block, mute } from "@/api/people";
import { postsApi, type FeedPost } from "@/api/posts";
import { WEBSITE_URL } from "@/config";
import { canActOnAuthor } from "@/lib/post-view";
import { useAccounts } from "@/state/accounts";
import { IconBan, IconExternalLink, IconFlag, IconTrash, IconVolumeOff } from "./icons";
import { useToast } from "./toast";
import { ActionMenu, type MenuItem } from "./ui";
import { personName } from "@ostracon/shared/display-name";

/** "…" on a post: share, report, mute, block; delete for your own. */
export function PostMenu({
  post,
  open,
  onClose,
  onRemoved,
  onAuthorHidden,
}: {
  post: FeedPost;
  open: boolean;
  onClose: () => void;
  onRemoved?: () => void;
  onAuthorHidden?: (authorId: string) => void;
}) {
  const { api, supabase, current } = useAccounts();
  const toast = useToast();
  if (!current || !supabase) return null;
  const author = post.author;
  const handle = author?.username ? personName(author.displayName, author.username) : "them";
  const items: MenuItem[] = [
    {
      label: "Share link",
      icon: IconExternalLink,
      onPress: () => Share.share({ message: `${WEBSITE_URL}/post/${post.id}`, url: `${WEBSITE_URL}/post/${post.id}` }),
    },
  ];
  if (post.isOwn) {
    items.push({
      label: "Delete post",
      icon: IconTrash,
      destructive: true,
      onPress: () =>
        Alert.alert("Delete this post?", "It and its comments are gone for good.", [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                await postsApi.remove(api, post.id);
                toast("Post deleted");
                onRemoved?.();
              } catch (e) {
                toast(friendlyError(e));
              }
            },
          },
        ]),
    });
  } else {
    items.push({
      label: "Report post",
      icon: IconFlag,
      onPress: () => router.push({ pathname: "/report", params: { type: "post", targetId: post.id } }),
    });
    if (author && canActOnAuthor(author.id, current.userId)) {
      items.push(
        {
          label: `Mute ${handle}`,
          icon: IconVolumeOff,
          detail: "Hide their posts. They won't know.",
          onPress: async () => {
            try {
              await mute(api, author.id);
              toast(`Muted ${handle}`);
              onAuthorHidden?.(author.id);
            } catch (e) {
              toast(friendlyError(e));
            }
          },
        },
        {
          label: `Block ${handle}`,
          icon: IconBan,
          destructive: true,
          detail: "They can't see your posts or message you.",
          onPress: () =>
            Alert.alert(`Block ${handle}?`, "You won't see each other's posts, and neither of you can message the other.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Block",
                style: "destructive",
                onPress: async () => {
                  try {
                    await block(api, author.id);
                    toast(`Blocked ${handle}`);
                    onAuthorHidden?.(author.id);
                  } catch (e) {
                    toast(friendlyError(e));
                  }
                },
              },
            ]),
        },
        {
          label: `Report ${handle}`,
          icon: IconFlag,
          onPress: () => router.push({ pathname: "/report", params: { type: "user", targetId: author.id, label: handle } }),
        },
      );
    }
  }
  return <ActionMenu open={open} onClose={onClose} items={items} />;
}
