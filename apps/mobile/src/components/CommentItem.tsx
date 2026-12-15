import { router } from "expo-router";
import { communityAdmin } from "@/api/community-admin";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";
import { useMemo, useRef, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { postsApi, setCommentLike, type CommentRow } from "@/api/posts";
import { commentLikeRefusal } from "@/lib/comment-likes";
import { htmlToText, parseHtml, textToHtml } from "@/lib/html";
import { haptics } from "@/lib/haptics";
import { ANONYMOUS_AUTHOR_LABEL, ANONYMOUS_LABEL, isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { formatPostTime } from "@ostracon/shared/format-time";
import { deleteCommentConfirm } from "@ostracon/shared/post-rules";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";
import { CrisisPanel } from "./CrisisPanel";
import { HtmlContent } from "./HtmlContent";
import { IconArrowBackUp, IconDots, IconFlag, IconHeart, IconHeartFilled, IconPencil, IconTrash } from "./icons";
import { MentionSuggestions, useMentions } from "./MentionSuggestions";
import { AnonymousAvatar, Tag } from "./PostBits";
import { useToast } from "./toast";
import { ActionMenu, Avatar, Button, Icon, IconButton, Txt, type MenuItem } from "./ui";
import { personName } from "@ostracon/shared/display-name";

/** Who a comment is by, for "Replying to …": "Anonymous · author" for an anonymous post's author. */
export function commentAuthorLabel(c: CommentRow): string {
  if (isAnonymousAuthor(c.user_id)) return ANONYMOUS_AUTHOR_LABEL;
  if (!c.author) return "someone";
  return personName(c.author.display_name, c.author.username);
}

/**
 * A comment (PostDetail.dc.html): name, "author" when the post's author wrote
 * it, "· 2h", "· edited"; the text; like and reply; and "…" (Edit and Delete
 * for yours, Report for anyone else's). Edit works in place, with @mentions,
 * as on the web.
 */
export function CommentItem({
  comment,
  isReply,
  isAuthor,
  onReply,
  onDeleted,
  onEdited,
  moderateCommunity = null,
}: {
  comment: CommentRow;
  isReply?: boolean;
  /** Written by the post's author (anonymous authors are known by the placeholder). */
  isAuthor?: boolean;
  onReply?: () => void;
  onDeleted: () => void;
  /** After an edit is saved: the new HTML. */
  onEdited?: (content: string) => void;
  /** You run the post's community (its URL name): "Remove comment" (F.28). */
  moderateCommunity?: string | null;
}) {
  const c = useColors();
  const { api, current } = useAccounts();
  const toast = useToast();
  const [liked, setLiked] = useState(comment.likedByMe);
  const [count, setCount] = useState(comment.likeCount);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [crisis, setCrisis] = useState(false);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  // Set only just after picking a person, to put the cursor after the name.
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined);
  const suggest = useMentions(editing ? editText : "", selection);
  const saving = useRef(false);
  const blocks = useMemo(() => parseHtml(comment.content), [comment.content]);
  const anonymous = isAnonymousAuthor(comment.user_id);
  const name = anonymous ? ANONYMOUS_LABEL : comment.author ? personName(comment.author.display_name, comment.author.username) : "someone";

  async function toggleLike() {
    if (!current || saving.current) return;
    saving.current = true;
    haptics.light();
    const next = !liked;
    setLiked(next);
    setCount((n) => Math.max(0, n + (next ? 1 : -1)));
    try {
      const like = await setCommentLike(api, comment.id, next);
      setLiked(like.liked);
      setCount(like.likeCount);
    } catch (e) {
      setLiked(!next);
      setCount((n) => Math.max(0, n + (next ? -1 : 1)));
      toast((e instanceof ApiError ? commentLikeRefusal(next, e.status, e.body) : null) ?? friendlyError(e));
    } finally {
      saving.current = false;
    }
  }

  function startEdit() {
    setEditText(htmlToText(comment.content));
    setSelection(null);
    setEditing(true);
  }

  async function saveEdit() {
    const text = editText.trim();
    if (!text || text === htmlToText(comment.content).trim()) {
      setEditing(false);
      return;
    }
    setSavingEdit(true);
    try {
      const html = textToHtml(text);
      const res = await postsApi.editComment(api, comment.id, html);
      onEdited?.(html);
      setEditing(false);
      setCrisis(!!res.showCrisisResources);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setSavingEdit(false);
    }
  }

  const confirm = deleteCommentConfirm(!!isReply);
  const items: MenuItem[] = comment.isMine
    ? [
        { label: "Edit", icon: IconPencil, onPress: startEdit },
        {
          label: "Delete",
          icon: IconTrash,
          destructive: true,
          onPress: () =>
            Alert.alert(confirm.title, confirm.body, [
              { text: "Cancel", style: "cancel" },
              {
                text: confirm.confirm,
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
        ...(moderateCommunity
          ? [
              {
                label: COMMUNITY_MOD_TEXT.removeComment,
                icon: IconTrash,
                destructive: true,
                onPress: () =>
                  Alert.alert(COMMUNITY_MOD_TEXT.removeCommentConfirm.title, COMMUNITY_MOD_TEXT.removeCommentConfirm.body, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: COMMUNITY_MOD_TEXT.removeCommentConfirm.confirm,
                      style: "destructive",
                      onPress: async () => {
                        try {
                          await communityAdmin.removeComment(api, moderateCommunity, comment.id);
                          toast(COMMUNITY_MOD_TEXT.removeCommentConfirm.done);
                          onDeleted();
                        } catch (e) {
                          toast(friendlyError(e));
                        }
                      },
                    },
                  ]),
              } satisfies MenuItem,
            ]
          : []),
      ];

  return (
    <View style={{ flexDirection: "row", gap: 10, paddingLeft: isReply ? 46 : 0 }}>
      <Pressable
        disabled={anonymous || !comment.author}
        onPress={() => comment.author && router.push(`/profile/${comment.author.username}`)}
        accessibilityRole={anonymous ? undefined : "link"}
      >
        {anonymous ? (
          <AnonymousAvatar size={isReply ? 28 : 34} />
        ) : (
          <Avatar uri={comment.author?.avatar_url} name={comment.author?.username} size={isReply ? 28 : 34} />
        )}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        {/* Name, "author", "· 2h · edited", and the options button top right (as on the web). */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 6, rowGap: 2 }}>
            <Txt variant="small" style={{ fontFamily: FONTS.sansSemibold, flexShrink: 1 }} numberOfLines={1}>
              {name}
            </Txt>
            {anonymous || isAuthor ? <Tag label="author" /> : null}
            <Txt variant="meta">
              · {formatPostTime(new Date(comment.created_at))}
              {comment.is_edited ? " · edited" : ""}
            </Txt>
          </View>
          <View style={{ marginTop: -10, marginRight: -10 }}>
            <IconButton icon={IconDots} label="Comment options" size={18} tone="pencil" onPress={() => setMenu(true)} />
          </View>
        </View>
        {editing ? (
          <View style={{ gap: 8 }}>
            <MentionSuggestions
              people={suggest.people}
              onPick={(person) => {
                const next = suggest.pick(person);
                if (!next) return;
                setEditText(next.text);
                setSelection(next.selection);
                setForced(next.selection);
              }}
            />
            <TextInput
              autoFocus
              value={editText}
              onChangeText={setEditText}
              selection={forced}
              onSelectionChange={(e) => {
                setSelection(e.nativeEvent.selection);
                setForced(undefined);
              }}
              multiline
              maxLength={5000}
              accessibilityLabel="Edit your comment"
              selectionColor={c.coral}
              style={{
                minHeight: 80,
                maxHeight: 200,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.ruleStrong,
                backgroundColor: c.paper,
                paddingHorizontal: 12,
                paddingTop: 10,
                paddingBottom: 10,
                fontFamily: FONTS.sans,
                fontSize: 15,
                color: c.ink,
                textAlignVertical: "top",
              }}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label="Save" size="sm" loading={savingEdit} disabled={!editText.trim()} onPress={saveEdit} />
              <Button label="Cancel" size="sm" kind="ghost" onPress={() => setEditing(false)} />
            </View>
          </View>
        ) : (
          <HtmlContent blocks={blocks} size={16} lineHeight={1.5} selectable />
        )}
        {crisis ? <CrisisPanel context="comment" onDismiss={() => setCrisis(false)} /> : null}
        <View style={{ flexDirection: "row", alignItems: "center", marginLeft: -10 }}>
          <Pressable
            onPress={toggleLike}
            accessibilityRole="button"
            accessibilityLabel={`Like, ${count}`}
            accessibilityState={{ selected: liked }}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 10 }}
          >
            {liked ? <Icon icon={IconHeartFilled} size={17} color={c.coral} /> : <Icon icon={IconHeart} size={17} tone="pencil" />}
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
              accessibilityLabel={`Reply to ${name}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 10 }}
            >
              <Icon icon={IconArrowBackUp} size={17} tone="pencil" />
              <Txt variant="small" tone="pencil">
                Reply
              </Txt>
            </Pressable>
          ) : null}
        </View>
      </View>
      <ActionMenu open={menu} onClose={() => setMenu(false)} items={items} />
    </View>
  );
}
