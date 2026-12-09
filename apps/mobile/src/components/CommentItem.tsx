import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { friendlyError } from "@/api/http";
import { postsApi, setCommentLike, type CommentRow } from "@/api/posts";
import { parseHtml } from "@/lib/html";
import { haptics } from "@/lib/haptics";
import { ANONYMOUS_AUTHOR_LABEL, isAnonymousAuthor } from "@/lib/shared/anonymous";
import { formatTimeAgo } from "@/lib/shared/format-time";
import { useAccounts } from "@/state/accounts";
import { FONTS } from "@/theme/tokens";
import { HtmlContent } from "./HtmlContent";
import { IconArrowBackUp, IconDots, IconFlag, IconHeart, IconTrash } from "./icons";
import { useToast } from "./toast";
import { ActionMenu, Avatar, Icon, IconButton, Txt, type MenuItem } from "./ui";

export function commentAuthorLabel(c: CommentRow): string {
  if (isAnonymousAuthor(c.user_id)) return ANONYMOUS_AUTHOR_LABEL;
  if (!c.author) return "someone";
  return c.author.display_name ? `${c.author.display_name} · @${c.author.username}` : `@${c.author.username}`;
}

/** A comment: author ("Anonymous · author" for an anonymous post's author), text, like, reply. */
export function CommentItem({
  comment,
  isReply,
  onReply,
  onDeleted,
}: {
  comment: CommentRow;
  isReply?: boolean;
  onReply?: () => void;
  onDeleted: () => void;
}) {
  const { api, supabase, current } = useAccounts();
  const toast = useToast();
  const [liked, setLiked] = useState(comment.likedByMe);
  const [count, setCount] = useState(comment.likeCount);
  const [menu, setMenu] = useState(false);
  const blocks = useMemo(() => parseHtml(comment.content), [comment.content]);
  const anonymous = isAnonymousAuthor(comment.user_id);

  async function toggleLike() {
    if (!supabase || !current) return;
    haptics.light();
    const next = !liked;
    setLiked(next);
    setCount((n) => n + (next ? 1 : -1));
    try {
      await setCommentLike(supabase, comment.id, current.userId, next);
    } catch {
      setLiked(!next);
      setCount((n) => n + (next ? -1 : 1));
      toast("Couldn't save that.");
    }
  }

  const items: MenuItem[] = comment.isMine
    ? [
        {
          label: "Delete comment",
          icon: IconTrash,
          destructive: true,
          onPress: () =>
            Alert.alert("Delete this comment?", isReply ? undefined : "Its replies go too.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: async () => {
                  try {
                    await postsApi.deleteComment(api, comment.id);
                    onDeleted();
                  } catch (e) {
                    toast(friendlyError(e));
                  }
                },
              },
            ]),
        },
      ]
    : [
        {
          label: "Report comment",
          icon: IconFlag,
          onPress: () => router.push({ pathname: "/report", params: { type: "comment", targetId: comment.id } }),
        },
      ];

  return (
    <View style={{ flexDirection: "row", gap: 10, paddingLeft: isReply ? 46 : 0 }}>
      <Pressable
        disabled={anonymous || !comment.author}
        onPress={() => comment.author && router.push(`/profile/${comment.author.username}`)}
        accessibilityRole={anonymous ? undefined : "link"}
      >
        <Avatar uri={anonymous ? null : comment.author?.avatar_url} name={anonymous ? "A" : comment.author?.username} size={isReply ? 28 : 34} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Txt variant="small" style={{ fontFamily: FONTS.sansSemibold, flexShrink: 1 }} numberOfLines={1}>
            {commentAuthorLabel(comment)}
          </Txt>
          <Txt variant="meta">
            {formatTimeAgo(new Date(comment.created_at))}
            {comment.is_edited ? " · edited" : ""}
          </Txt>
        </View>
        <HtmlContent blocks={blocks} size={16} lineHeight={1.5} selectable />
        <View style={{ flexDirection: "row", alignItems: "center", marginLeft: -10 }}>
          <Pressable
            onPress={toggleLike}
            accessibilityRole="button"
            accessibilityLabel={`Like, ${count}`}
            accessibilityState={{ selected: liked }}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 10 }}
          >
            <Icon icon={IconHeart} size={17} tone={liked ? "coral" : "pencil"} />
            {count > 0 ? (
              <Txt variant="small" tone={liked ? "coral" : "pencil"}>
                {count}
              </Txt>
            ) : null}
          </Pressable>
          {!isReply && onReply ? (
            <Pressable
              onPress={onReply}
              accessibilityRole="button"
              style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 10 }}
            >
              <Icon icon={IconArrowBackUp} size={17} tone="pencil" />
              <Txt variant="small" tone="pencil">
                Reply
              </Txt>
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }} />
          <IconButton icon={IconDots} label="Comment options" size={18} tone="pencil" onPress={() => setMenu(true)} />
        </View>
      </View>
      <ActionMenu open={menu} onClose={() => setMenu(false)} items={items} />
    </View>
  );
}
