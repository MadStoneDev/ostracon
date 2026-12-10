import { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { loadNotifications, markAllRead, markRead } from "@/api/notifications";
import { IconBell } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Avatar, Chip, ChipRow, EmptyState, Loading, Screen, Txt } from "@/components/ui";
import { openPath } from "@/lib/open";
import {
  NOTIFICATION_FILTERS,
  actorsLine,
  groupNotifications,
  notificationAction,
  notificationHref,
  notificationMatches,
  notificationTime,
  systemNotificationText,
  type NotificationFilter,
  type NotificationGroup,
  type NotificationItem,
} from "@ostracon/shared/notifications";
import { reactionByKey } from "@ostracon/shared/reactions";
import { useSession } from "@/state/accounts";
import { useCached, useRevalidateOnFocus, useScrollMemory } from "@/state/cache";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";

/** Notifications: filters, grouped reactions, unread dots, mark all read. */
export default function Notifications() {
  const c = useColors();
  const { supabase, userId } = useSession();
  const unread = useUnread();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [refreshing, setRefreshing] = useState(false);
  // From the cache at once, then quietly again each time the tab comes into view (F.20).
  const q = useCached<NotificationItem[]>(userId, "notifications", () => loadNotifications(supabase, userId));
  useRevalidateOnFocus(userId, "notifications", q.refresh, 0);
  const items = useMemo(() => q.data ?? (q.error ? [] : null), [q.data, q.error]);
  const setItems = (fn: (list: NotificationItem[] | null) => NotificationItem[] | null) => q.mutate((list) => fn(list ?? null) ?? undefined);
  const refreshList = q.refresh;
  const load = useCallback(() => {
    void refreshList().finally(() => setRefreshing(false));
  }, [refreshList]);
  const listRef = useRef<FlatList<NotificationGroup>>(null);
  const scroll = useScrollMemory(userId, "notifications", listRef);

  const groups = useMemo(() => groupNotifications((items ?? []).filter((n) => notificationMatches(n, filter))), [items, filter]);
  const anyUnread = (items ?? []).some((n) => !n.read);

  async function open(g: NotificationGroup) {
    if (g.unread) {
      setItems((list) => list?.map((n) => (g.ids.includes(n.id) ? { ...n, read: true } : n)) ?? null);
      markRead(supabase, userId, g.ids).then(unread.refresh);
    }
    openPath(notificationHref(g.lead));
  }

  async function readAll() {
    setItems((list) => list?.map((n) => ({ ...n, read: true })) ?? null);
    await markAllRead(supabase, userId);
    unread.refresh();
  }

  function line(g: NotificationGroup): { who: string | null; what: string } {
    const system = systemNotificationText(g.lead.type);
    if (system) return { who: null, what: system };
    const who = actorsLine(g.actors.map((a) => a.name));
    return { who, what: notificationAction(g.lead.type, reactionByKey(g.lead.reaction_key)?.label) };
  }

  return (
    <Screen edges={["top"]}>
      <TopBar title="Notifications" notifications={false} divider={false} />
      {/* Notifications.dc.html: the filters, then Mark all read, under the top bar. */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingTop: 4, paddingBottom: 10 }}>
        <View style={{ flex: 1 }}>
          <ChipRow>
            {NOTIFICATION_FILTERS.map((f) => (
              <Chip
                key={f.value}
                label={f.label}
                selected={filter === f.value}
                onPress={() => {
                  setFilter(f.value);
                }}
              />
            ))}
          </ChipRow>
        </View>
        {anyUnread ? (
          <Pressable
            onPress={readAll}
            accessibilityRole="button"
            style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, marginRight: SPACE.screen - 12 }}
          >
            <Txt variant="small" tone="coral" style={{ fontFamily: FONTS.sansMedium }}>
              Mark all read
            </Txt>
          </Pressable>
        ) : null}
      </View>
      {items === null ? (
        <Loading />
      ) : (
        <FlatList
          ref={listRef}
          {...scroll}
          data={groups}
          keyExtractor={(g) => g.id}
          renderItem={({ item: g }) => {
            const { who, what } = line(g);
            const quote = g.lead.commentExcerpt ?? g.lead.post?.excerpt ?? null;
            return (
              <Pressable
                onPress={() => open(g)}
                accessibilityRole="button"
                accessibilityLabel={`${g.unread ? "Unread. " : ""}${who ? `${who} ` : ""}${what}. ${notificationTime(g.lead.created_at)}`}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  gap: 12,
                  paddingHorizontal: SPACE.screen,
                  paddingVertical: 14,
                  backgroundColor: pressed ? c.sand : g.unread ? c.coralTint : "transparent",
                })}
              >
                <Avatar uri={g.actors[0]?.actor?.avatar_url} name={g.actors[0]?.actor?.username ?? g.actors[0]?.name} size={40} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Txt variant="ui">
                    {who ? <Txt variant="uiStrong">{who} </Txt> : null}
                    {what}
                  </Txt>
                  {quote ? (
                    <Txt variant="small" tone="pencil" numberOfLines={2}>
                      “{quote}”
                    </Txt>
                  ) : null}
                  <Txt variant="meta">{notificationTime(g.lead.created_at)}</Txt>
                </View>
                {g.unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.coral, marginTop: 8 }} /> : null}
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule }} />}
          ListEmptyComponent={<EmptyState icon={IconBell} title={filter === "all" ? "Nothing yet" : "Nothing here yet"} body="Reactions, comments, follows and messages show up here." />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={c.pencil}
            />
          }
        />
      )}
    </Screen>
  );
}
