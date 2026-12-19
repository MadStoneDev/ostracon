import { goToTab } from "@/lib/nav";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { KeyboardAvoid } from "@/components/Keyboard";
import { ApiError, friendlyError } from "@/api/http";
import {
  loadConversation,
  loadReactions,
  markConversationRead,
  messagesApi,
  olderMessages,
  setConversationMuted,
  setMessageReaction,
  uploadMedia,
  type ConversationData,
  type Message,
} from "@/api/messages";
import { block } from "@/api/people";
import { CrisisPanel } from "@/components/CrisisPanel";
import {
  IconBan,
  IconBell,
  IconBellOff,
  IconChevronLeft,
  IconDots,
  IconFlag,
  IconGif,
  IconMessageReport,
  IconMicrophone,
  IconPhoto,
  IconPlus,
  IconTrash,
  IconUser,
  IconDoorExit,
  IconUserPlus,
} from "@/components/icons";
import { GifSheet } from "@/components/messages/GifSheet";
import { MessageBubble } from "@/components/messages/MessageBubble";
import { RequestCard } from "@/components/messages/RequestCard";
import { VoiceSheet } from "@/components/messages/VoiceSheet";
import { REACTION_ICONS } from "@/components/ReactionBar";
import { ReplyBox } from "@/components/ReplyBox";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { ActionMenu, Avatar, Button, EmptyState, Field, Icon, IconButton, Loading, Screen, Sheet, Txt, type MenuItem } from "@/components/ui";
import { Image } from "expo-image";
import { MAX_ALT_TEXT_LENGTH, normaliseAltText } from "@ostracon/shared/uploads";
import { addMessage, chatRows, mergeOlder } from "@/lib/chat";
import { haptics } from "@/lib/haptics";
import { conversationRefusal } from "@/lib/requests";
import {
  GROUP_MAX_MEMBERS,
  INBOX_WORDS,
  blockConfirm,
  conversationName,
  groupNoticeText,
  inboxTime,
  isGroupNotice,
  personName,
} from "@ostracon/shared/inbox";
import { applyReactionToggle, MESSAGE_REACTIONS, type MessageReactionKey } from "@ostracon/shared/message-reactions";
import { MAX_MESSAGE_LENGTH } from "@ostracon/shared/message-rules";
import { messageAsLabel } from "@ostracon/shared/posting-as";
import { useSession } from "@/state/accounts";
import { viewCache } from "@/state/cache";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";

type Chat = Extract<ConversationData, { kind: "chat" }>;

/** A conversation: live messages, photos, GIFs, voice, reactions, report. */
export default function Conversation() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { supabase, api, userId, account } = useSession();
  const unread = useUnread();
  const toast = useToast();
  // What this conversation showed last time (or a press-in prefetch), in
  // memory only (F.20: message contents never go to disk), shown at once
  // while it's fetched again.
  const cacheKey = `conversation:${id}`;
  const [cached] = useState(() => viewCache.get<ConversationData>(userId, cacheKey)?.data ?? null);
  const cachedChat = cached?.kind === "chat" ? cached : null;
  const [data, setData] = useState<ConversationData | null>(cached);
  const [messages, setMessages] = useState<Message[]>(cachedChat?.messages ?? []);
  const [reactions, setReactions] = useState<Chat["reactions"]>(cachedChat?.reactions ?? {});
  const [hasOlder, setHasOlder] = useState(cachedChat?.hasOlder ?? false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [muted, setMuted] = useState(cachedChat?.muted ?? false);
  const [crisis, setCrisis] = useState<null | "sent" | "blocked">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Message | null>(null);
  const [menu, setMenu] = useState(false);
  const [attach, setAttach] = useState(false);
  const [gifs, setGifs] = useState(false);
  const [voice, setVoice] = useState(false);
  const [uploading, setUploading] = useState(false);
  // A photo picked, waiting for its alt text (optional) before it's sent.
  const [photo, setPhoto] = useState<{ uri: string; mime: string | null } | null>(null);
  const [photoAlt, setPhotoAlt] = useState("");
  const idsRef = useRef<Set<string>>(new Set());
  // Everyone with a name on screen; a group notice from anyone else reloads the members.
  const knownRef = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    // Shares a press-in prefetch that's still running.
    const d = await viewCache.dedupe(userId, cacheKey, () => loadConversation(supabase, userId, id));
    setData(d);
    if (d.kind === "chat") {
      knownRef.current = new Set([userId, ...d.others.map((p) => p.id), ...d.formerMembers.map((p) => p.id)]);
      setMessages(d.messages);
      setReactions(d.reactions);
      setHasOlder(d.hasOlder);
      setMuted(d.muted);
      markConversationRead(api, id).then(unread.refresh);
    }
  }, [supabase, api, userId, id, cacheKey, unread]);

  // For the live handler, which shouldn't resubscribe when load changes.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    load().catch(() => setData((d) => d ?? { kind: "missing" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per conversation; unread.refresh changes identity
  }, [supabase, userId, id]);

  // Keep the memory copy in step with what's on screen (live messages,
  // reactions), for the next time it's opened.
  useEffect(() => {
    if (data?.kind !== "chat") {
      if (data) viewCache.set(userId, cacheKey, data);
      return;
    }
    viewCache.set<ConversationData>(userId, cacheKey, { ...data, messages, reactions, hasOlder, muted });
  }, [data, messages, reactions, hasOlder, muted, userId, cacheKey]);

  useEffect(() => {
    idsRef.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  // Live: new, edited and removed messages, and reactions on these messages.
  useEffect(() => {
    if (data?.kind !== "chat") return;
    const filter = `conversation_id=eq.${id}`;
    const reactionChanged = (row: unknown) => {
      const mid = (row as { message_id?: string } | null)?.message_id;
      if (mid && idsRef.current.has(mid)) loadReactions(supabase, userId, [mid]).then((r) => setReactions((all) => ({ ...all, [mid]: r[mid] ?? [] })));
    };
    const ch = supabase
      .channel(`conversation:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter }, (p) => {
        const m = p.new as Message;
        setMessages((list) => addMessage(list, m));
        // Someone just joined ("<inviter> added <name>"): read the members again for their name.
        if (isGroupNotice(m) && m.sender_id && !knownRef.current.has(m.sender_id)) loadRef.current().catch(() => {});
        markConversationRead(api, id).then(unread.refresh);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter }, (p) => {
        const m = p.new as Message;
        setMessages((list) => list.map((x) => (x.id === m.id ? m : x)));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages", filter }, (p) => {
        const gone = (p.old as { id?: string }).id;
        setMessages((list) => list.filter((x) => x.id !== gone));
      })
      // Reactions: INSERT and UPDATE only (a removal is an UPDATE with
      // removed_at set, migration 017). DELETE events carry nothing but a
      // random row id, so they're ignored.
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reactions" }, (p) => reactionChanged(p.new))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "message_reactions" }, (p) => reactionChanged(p.new))
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [data?.kind, supabase, api, userId, id, unread.refresh]);

  const chat = data?.kind === "chat" ? data : null;
  // Former members too, so "<name> left" and their old messages keep a name.
  const people = useMemo(
    () => new Map([...(chat?.formerMembers ?? []), ...(chat?.others ?? [])].map((p) => [p.id, p])),
    [chat?.others, chat?.formerMembers],
  );
  const rows = useMemo(() => [...chatRows(messages, userId)].reverse(), [messages, userId]);
  const nameOf = (pid: string) => {
    const p = people.get(pid);
    return p ? personName(p) : null;
  };

  if (!data) {
    return (
      <Screen>
        <TopBar back title="Conversation" search={false} />
        <Loading />
      </Screen>
    );
  }
  if (data.kind === "missing") {
    return (
      <Screen>
        <TopBar back title="Conversation" search={false} />
        <EmptyState title={INBOX_WORDS.unavailable} />
      </Screen>
    );
  }
  if (data.kind === "invite") {
    return (
      <Screen>
        <TopBar back title="Group invite" search={false} />
        <View style={{ padding: SPACE.screen }}>
          <RequestCard request={data.request} onDone={(accepted) => (accepted ? load() : router.back())} />
        </View>
      </Screen>
    );
  }

  const c2 = data;
  const person = c2.isGroup ? null : (c2.others[0] ?? null);
  const name = conversationName(c2.title, c2.isGroup, c2.others);
  const waitingOnMe = !c2.isAccepted && c2.initiatedBy !== userId;

  async function send(body: {
    content: string | null;
    messageType: "text" | "image" | "gif" | "voice";
    mediaUrl?: string | null;
    mediaAlt?: string | null;
  }): Promise<boolean> {
    setNotice(null);
    try {
      const r = await messagesApi.send(api, id, body);
      haptics.light();
      setMessages((list) => addMessage(list, r.message));
      if (r.showCrisisResources) setCrisis("sent");
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        setNotice(e.message);
        if (e.body.showCrisisResources) setCrisis("blocked");
      } else toast(friendlyError(e));
      return false;
    }
  }

  async function sendUpload(uri: string, kind: "image" | "voice", mime?: string | null, alt?: string | null) {
    setUploading(true);
    try {
      const url = await uploadMedia(api, uri, kind, mime);
      await send({ content: null, messageType: kind, mediaUrl: url, ...(alt ? { mediaAlt: alt } : {}) });
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setUploading(false);
    }
  }

  async function pickPhoto() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, exif: false });
    if (r.canceled || !r.assets[0]) return;
    setPhotoAlt("");
    setPhoto({ uri: r.assets[0].uri, mime: r.assets[0].mimeType ?? null });
  }

  function sendPhoto() {
    if (!photo) return;
    const alt = normaliseAltText(photoAlt);
    if (!alt.ok) {
      toast(alt.error);
      return;
    }
    const p = photo;
    setPhoto(null);
    void sendUpload(p.uri, "image", p.mime, alt.value);
  }

  async function react(m: Message, key: MessageReactionKey) {
    haptics.light();
    const before = reactions[m.id] ?? [];
    setReactions((all) => ({ ...all, [m.id]: applyReactionToggle(before, key) }));
    const on = !before.some((r) => r.key === key && r.mine);
    try {
      const after = await setMessageReaction(api, m.id, key, on);
      setReactions((all) => ({ ...all, [m.id]: after }));
    } catch {
      setReactions((all) => ({ ...all, [m.id]: before }));
      toast("Couldn't react. Try again.");
    }
  }

  async function loadOlder() {
    if (!hasOlder || loadingOlder || !messages.length) return;
    setLoadingOlder(true);
    try {
      const older = await olderMessages(supabase, id, messages[0].created_at);
      setMessages((list) => mergeOlder(older, list));
      setHasOlder(older.length > 0 && older.length >= 50);
      const r = await loadReactions(supabase, userId, older.map((m) => m.id));
      setReactions((all) => ({ ...all, ...r }));
    } finally {
      setLoadingOlder(false);
    }
  }

  function messageMenu(m: Message): MenuItem[] {
    const items: MenuItem[] = MESSAGE_REACTIONS.map((r) => ({
      label: (reactions[m.id] ?? []).some((x) => x.key === r.key && x.mine) ? `Remove ${r.label}` : r.label,
      icon: REACTION_ICONS[r.icon],
      onPress: () => react(m, r.key),
    }));
    if (m.sender_id === userId) {
      items.push({
        label: "Delete message",
        icon: IconTrash,
        destructive: true,
        onPress: () =>
          messagesApi
            .remove(api, m.id)
            .then(() => setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, is_deleted: true } : x))))
            .catch((e) => toast(friendlyError(e))),
      });
    } else {
      items.push({ label: "Report message", icon: IconMessageReport, destructive: true, onPress: () => router.push({ pathname: "/report", params: { type: "message", targetId: m.id } }) });
    }
    return items;
  }

  // The person's one name (DESIGN.md › Names).
  const personLabel = person ? personName(person) : null;

  function confirmBlock() {
    if (!person || !personLabel) return;
    const confirm = blockConfirm(personLabel, false);
    Alert.alert(confirm.title, confirm.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: () =>
          block(api, person.id)
            .then(() => {
              toast(`Blocked ${personLabel}`);
              router.back();
            })
            .catch(() => toast("Couldn't block them")),
      },
    ]);
  }

  // Conversation.dc.html: the same items, order and icons as the web.
  const convoMenu: MenuItem[] = [
    {
      label: muted ? "Unmute conversation" : "Mute conversation",
      icon: muted ? IconBell : IconBellOff,
      onPress: () =>
        setConversationMuted(api, id, !muted)
          .then((now) => {
            haptics.selection();
            setMuted(now);
            toast(now ? INBOX_WORDS.mutedToast : INBOX_WORDS.unmutedToast);
          })
          .catch((e) => toast((e instanceof ApiError && conversationRefusal(muted ? "unmute" : "mute", e.status, e.body)?.message) || friendlyError(e))),
    },
    ...(person && personLabel
      ? [
          { label: "View profile", icon: IconUser, onPress: () => router.push(`/profile/${person.username}`) },
          { label: `Report ${personLabel}`, icon: IconFlag, onPress: () => router.push({ pathname: "/report", params: { type: "user", targetId: person.id, label: personLabel } }) },
          // After the menu has closed: iOS won't present an alert over a sheet that's still dismissing.
          { label: `Block ${personLabel}`, icon: IconBan, destructive: true, onPress: () => setTimeout(confirmBlock, 400) },
        ]
      : []),
    // Groups: add people (F.26: the New message picker; anyone in the group,
    // up to 50 people), then leave, after a confirm (F.25). 1:1 chats keep
    // Delete in the inbox.
    ...(c2.isGroup && c2.others.length + 1 < GROUP_MAX_MEMBERS
      ? [{ label: INBOX_WORDS.addPeople, icon: IconUserPlus, onPress: () => router.push({ pathname: "/messages/new", params: { group: id } }) }]
      : []),
    ...(c2.isGroup ? [{ label: INBOX_WORDS.leaveGroup, icon: IconDoorExit, destructive: true, onPress: () => setTimeout(confirmLeave, 400) }] : []),
  ];

  function confirmLeave() {
    Alert.alert(INBOX_WORDS.leaveConfirmTitle, INBOX_WORDS.leaveConfirmBody, [
      { text: "Cancel", style: "cancel" },
      {
        text: INBOX_WORDS.leaveConfirm,
        style: "destructive",
        onPress: () =>
          api
            .post(`/api/conversations/${id}/leave`)
            .then(() => {
              haptics.selection();
              toast(INBOX_WORDS.leftToast);
              void unread.refresh();
              goToTab("/messages");
            })
            .catch((e) => toast(friendlyError(e))),
      },
    ]);
  }

  return (
    <Screen>
      {/* Conversation.dc.html: back, their avatar, name and @handle (a group: its name and how many people), options. */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.rule, backgroundColor: c.sheet }}>
        <IconButton icon={IconChevronLeft} label="Back to messages" onPress={() => (router.canGoBack() ? router.back() : goToTab("/messages"))} />
        <Pressable
          onPress={person ? () => router.push(`/profile/${person.username}`) : undefined}
          disabled={!person}
          accessibilityRole={person ? "link" : "header"}
          accessibilityLabel={person ? `${name}, @${person.username}. View profile` : `${name}, ${c2.others.length + 1} people`}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
        >
          <Avatar uri={person?.avatar_url} name={person ? person.username : name} size={38} />
          <View style={{ flex: 1 }}>
            <Txt variant="uiStrong" numberOfLines={1}>
              {name}
            </Txt>
            <Txt variant="meta" numberOfLines={1}>
              {person ? `@${person.username}` : `${c2.others.length + 1} people`}
            </Txt>
          </View>
        </Pressable>
        {muted ? <Icon icon={IconBellOff} size={18} tone="pencil" /> : null}
        <IconButton icon={IconDots} label="Conversation options" onPress={() => setMenu(true)} />
      </View>
      <KeyboardAvoid>
        <FlatList
          inverted
          data={rows}
          keyExtractor={(r) => r.id}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          contentContainerStyle={{ paddingVertical: 12 }}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={loadingOlder ? <Loading label="Loading older messages" /> : undefined}
          ListHeaderComponent={
            crisis || notice ? (
              <View style={{ padding: SPACE.screen, gap: 10 }}>
                {notice ? (
                  <Txt variant="small" tone="pencil" accessibilityRole="alert">
                    {notice}
                  </Txt>
                ) : null}
                {crisis ? <CrisisPanel context="message" sent={crisis === "sent"} onDismiss={() => setCrisis(null)} /> : null}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            if (item.kind === "day") {
              return (
                <Txt variant="meta" style={{ textAlign: "center", paddingVertical: 10 }}>
                  {item.label}
                </Txt>
              );
            }
            const p = item.message.sender_id ? people.get(item.message.sender_id) : null;
            if (isGroupNotice(item.message)) {
              // "<name> left", "<inviter> added <name>" (You / you for yourself).
              const text = groupNoticeText(item.message, nameOf, userId);
              if (!text) return null;
              return (
                <Txt variant="meta" style={{ textAlign: "center", paddingVertical: 8 }}>
                  {text}
                </Txt>
              );
            }
            return (
              <MessageBubble
                message={item.message}
                mine={item.mine}
                sender={p ? { username: p.username, displayName: p.display_name ?? null, avatarUrl: p.avatar_url } : null}
                showSender={c2.isGroup && item.firstOfRun}
                showAvatar={item.lastOfRun}
                group={!!c2.isGroup}
                reactions={reactions[item.message.id] ?? []}
                onLongPress={() => {
                  haptics.selection();
                  setSelected(item.message);
                }}
                onReact={(k) => react(item.message, k)}
                time={item.lastOfRun ? inboxTime(item.message.created_at) : null}
              />
            );
          }}
          ListEmptyComponent={
            <View style={{ alignItems: "center", gap: 4, padding: 24, transform: [{ scaleY: -1 }] }}>
              <Txt variant="heading" style={{ textAlign: "center" }}>
                {INBOX_WORDS.conversationEmptyTitle}
              </Txt>
              <Txt variant="ui" tone="pencil" style={{ textAlign: "center" }}>
                {INBOX_WORDS.conversationEmptyBody}
              </Txt>
            </View>
          }
        />
        {waitingOnMe ? (
          <View style={{ padding: SPACE.screen, borderTopWidth: 1, borderTopColor: c.rule }}>
            <RequestCard
              request={{ id, from: person, group: null, message: messages[messages.length - 1] ?? null, createdAt: null }}
              onDone={(accepted) => (accepted ? load() : router.back())}
            />
          </View>
        ) : (
          <ReplyBox
            placeholder={messageAsLabel(account.username)}
            maxLength={MAX_MESSAGE_LENGTH}
            avatarSize={36}
            onSend={(text) => send({ content: text, messageType: "text" })}
            leading={
              <View style={{ paddingBottom: 6 }}>
                <IconButton icon={IconPlus} label="Add a photo, GIF or voice message" onPress={() => setAttach(true)} tone={uploading ? "pencil" : "ink"} />
              </View>
            }
          />
        )}
      </KeyboardAvoid>
      <ActionMenu
        open={attach}
        onClose={() => setAttach(false)}
        items={[
          // After the menu has closed: iOS won't present a sheet over one that's still dismissing.
          { label: "Photo", icon: IconPhoto, onPress: () => setTimeout(pickPhoto, 400) },
          { label: "GIF", icon: IconGif, onPress: () => setTimeout(() => setGifs(true), 400) },
          { label: "Voice message", icon: IconMicrophone, onPress: () => setTimeout(() => setVoice(true), 400) },
        ]}
      />
      <ActionMenu open={!!selected} onClose={() => setSelected(null)} items={selected ? messageMenu(selected) : []} />
      <ActionMenu open={menu} onClose={() => setMenu(false)} title={name} items={convoMenu} />
      <GifSheet
        open={gifs}
        onClose={() => setGifs(false)}
        onPick={(g) => {
          setGifs(false);
          send({ content: null, messageType: "gif", mediaUrl: g.url });
        }}
      />
      <Sheet open={!!photo} onClose={() => setPhoto(null)} title="Send a photo">
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 12 }}>
          {photo ? (
            <Image
              source={{ uri: photo.uri }}
              style={{ width: "100%", height: 200, borderRadius: RADII.card - 4 }}
              contentFit="contain"
              accessibilityIgnoresInvertColors
              accessibilityLabel="The photo you picked"
            />
          ) : null}
          <Field
            label={INBOX_WORDS.altTextLabel}
            value={photoAlt}
            onChangeText={setPhotoAlt}
            placeholder={INBOX_WORDS.altTextPlaceholder}
            maxLength={MAX_ALT_TEXT_LENGTH}
            multiline
          />
          <Button label="Send photo" full onPress={sendPhoto} />
        </View>
      </Sheet>
      <VoiceSheet open={voice} onClose={() => setVoice(false)} onSend={(uri) => sendUpload(uri, "voice")} />
    </Screen>
  );
}
