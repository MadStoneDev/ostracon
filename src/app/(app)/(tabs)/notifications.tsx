import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { loadNotifications, markAllRead, markRead } from "@/api/notifications";
import { IconBell } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Avatar, Chip, ChipRow, EmptyState, Loading, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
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
} from "@/lib/shared/notifications";
import { reactionByKey } from "@/lib/shared/reactions";
import { useSession } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

/** Notifications: filters, grouped reactions, unread dots, mark all read. */
export default function Notifications() {
  const c = useColors();
  const { supabase, userId } = useSession();
  const unread = useUnread();
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await loadNotifications(supabase, userId));
    } catch {
      setItems((x) => x ?? []);
    } finally {
      setRefreshing(false);
    }
  }, [supabase, userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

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
    haptics.selection();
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
      <TopBar
        title="Notifications"
        right={
          anyUnread ? (
            <Txt variant="small" tone="coral" onPress={readAll} accessibilityRole="button" style={{ paddingHorizontal: 8 }}>
              Mark all read
            </Txt>
          ) : undefined
        }
      />
      <View style={{ paddingVertical: 10 }}>
        <ChipRow>
          {NOTIFICATION_FILTERS.map((f) => (
            <Chip
              key={f.value}
              label={f.label}
              selected={filter === f.value}
              onPress={() => {
                haptics.selection();
                setFilter(f.value);
              }}
            />
          ))}
        </ChipRow>
      </View>
      {items === null ? (
        <Loading />
      ) : (
        <FlatList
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
