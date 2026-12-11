import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { friendlyError } from "@/api/http";
import { loadConversation, loadInbox, type InboxChat, type InboxRequest } from "@/api/messages";
import { IconBellOff, IconMessages } from "@/components/icons";
import { RequestCard } from "@/components/messages/RequestCard";
import { TopBar } from "@/components/TopBar";
import { Avatar, EmptyState, ErrorNote, Icon, Loading, Screen, TabStrip, Txt } from "@/components/ui";
import { INBOX_WORDS, chatRowPreview, conversationName, inboxTime, isConversationUnread } from "@ostracon/shared/inbox";
import { useSession } from "@/state/accounts";
import { prefetch, useCached, useRevalidateOnFocus, useScrollMemory } from "@/state/cache";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

/** Messages (Inbox.dc.html): Chats and Requests (message requests and group invites). */
export default function Inbox() {
  const c = useColors();
  const { supabase, userId } = useSession();
  const unread = useUnread();
  const [tab, setTab] = useState<"chats" | "requests">("chats");
  const [refreshing, setRefreshing] = useState(false);
  // The inbox from memory at once (never on disk: message contents), then
  // quietly again each time the tab comes into view (F.20).
  const inbox = useCached<{ chats: InboxChat[]; requests: InboxRequest[] }>(userId, "inbox", () => loadInbox(supabase, userId));
  useRevalidateOnFocus(userId, "inbox", inbox.refresh, 0);
  const chats = inbox.data?.chats ?? null;
  const requests = inbox.data?.requests ?? [];
  const error = inbox.error ? friendlyError(inbox.error) : null;
  const setRequests = (fn: (rs: InboxRequest[]) => InboxRequest[]) => inbox.mutate((d) => (d ? { ...d, requests: fn(d.requests) } : d));
  const refreshInbox = inbox.refresh;
  const load = useCallback(() => {
    void refreshInbox().finally(() => setRefreshing(false));
  }, [refreshInbox]);
  // Press-in on a chat: start loading it (reads only; opening it marks it read).
  const warmConversation = (id: string) => prefetch(userId, `conversation:${id}`, () => loadConversation(supabase, userId, id));
  const chatsRef = useRef<FlatList<InboxChat>>(null);
  const requestsRef = useRef<FlatList<InboxRequest>>(null);
  const chatsScroll = useScrollMemory(userId, "inbox:chats", chatsRef);
  const requestsScroll = useScrollMemory(userId, "inbox:requests", requestsRef);

  // New messages anywhere: reload the list.
  useEffect(() => {
    const ch = supabase
      .channel(`inbox:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, userId, load]);

  const refresh = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
      tintColor={c.pencil}
    />
  );

  return (
    <Screen edges={["top"]}>
      {/* New message is the main button in the bottom nav while you're here (F.21). */}
      <TopBar title="Messages" divider={false} />
      <TabStrip
        options={[
          { value: "chats", label: "Chats" },
          { value: "requests", label: requests.length ? `Requests · ${requests.length}` : "Requests" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {chats === null && !error ? (
        <Loading />
      ) : error && chats === null ? (
        <ErrorNote message={error} onRetry={load} />
      ) : tab === "chats" ? (
        <FlatList
          ref={chatsRef}
          {...chatsScroll}
          data={chats ?? []}
          keyExtractor={(x) => x.id}
          refreshControl={refresh}
          renderItem={({ item }) => {
            const name = conversationName(item.title, item.isGroup, item.others);
            const isUnread = isConversationUnread(item.lastMessage, userId, item.lastReadAt);
            const preview = chatRowPreview(item.lastMessage, userId, item.lastSenderName, item.lastInviterName);
            return (
              <Pressable
                onPress={() => router.push(`/messages/${item.id}`)}
                onPressIn={() => warmConversation(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`${isUnread ? "Unread. " : ""}${name}. ${preview}. ${inboxTime(item.lastMessageAt)}${item.muted ? ". Muted" : ""}`}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: SPACE.screen, paddingVertical: 12, backgroundColor: pressed ? c.sand : "transparent" })}
              >
                <Avatar uri={item.isGroup ? null : item.others[0]?.avatar_url} name={item.isGroup ? name : item.others[0]?.username} size={48} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Txt variant={isUnread ? "uiStrong" : "ui"} numberOfLines={1} style={{ flexShrink: 1 }}>
                        {name}
                      </Txt>
                      {item.muted ? <Icon icon={IconBellOff} size={14} tone="pencil" /> : null}
                    </View>
                    <Txt variant="meta">{inboxTime(item.lastMessageAt)}</Txt>
                  </View>
                  <Txt variant="small" tone={isUnread ? "ink" : "pencil"} numberOfLines={1}>
                    {preview}
                  </Txt>
                </View>
                {isUnread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.coral }} /> : null}
              </Pressable>
            );
          }}
          ListEmptyComponent={<EmptyState icon={IconMessages} title={INBOX_WORDS.chatsEmptyTitle} body={INBOX_WORDS.chatsEmptyBody} />}
        />
      ) : (
        <FlatList
          ref={requestsRef}
          {...requestsScroll}
          data={requests}
          keyExtractor={(x) => x.id}
          refreshControl={refresh}
          contentContainerStyle={{ padding: SPACE.screen, gap: 12 }}
          renderItem={({ item }) => (
            <RequestCard
              request={item}
              onDone={(accepted) => {
                setRequests((rs) => rs.filter((r) => r.id !== item.id));
                unread.refresh();
                if (accepted) router.push(`/messages/${item.id}`);
                else load();
              }}
            />
          )}
          ListHeaderComponent={
            <Txt variant="small" tone="pencil" style={{ marginHorizontal: 6 }}>
              {INBOX_WORDS.requestsIntro}
            </Txt>
          }
          ListEmptyComponent={
            <Txt variant="ui" tone="pencil" style={{ textAlign: "center", marginVertical: 24 }}>
              {INBOX_WORDS.requestsEmpty}
            </Txt>
          }
        />
      )}
    </Screen>
  );
}
