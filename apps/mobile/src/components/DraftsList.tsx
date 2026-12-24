import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Alert, FlatList, Pressable, RefreshControl, View } from "react-native";
import { friendlyError } from "@/api/http";
import { IconTrash } from "@/components/icons";
import { ScheduledList } from "@/components/ScheduledList";
import { useToast } from "@/components/toast";
import { Button, EmptyState, ErrorNote, IconButton, Loading, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { useScrollMemory, viewCache } from "@/state/cache";
import { useScrollSignal } from "@/hooks/useScrollSignal";
import { useColors, useTheme } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";
import { formatTimeAgo } from "@ostracon/shared/format-time";
import { draftContext, type DraftSummary, type DraftsPage } from "@ostracon/shared/profile-tabs";
import { DELETE_DRAFT_CONFIRM, DRAFTS_EMPTY, DRAFTS_NOTE } from "@ostracon/shared/profile-copy";

/**
 * Your drafts (GET /api/me/drafts): posts and story chapters saved from
 * Write, here and on the web. Tap one to carry on with it; the bin throws
 * it away. Only you see them. What you've scheduled comes first (G.2).
 */
export function DraftsList({ header, reloadKey, toTop }: { header?: ReactElement; reloadKey?: number; /** Going up scrolls to the top. */ toTop?: number }) {
  const c = useColors();
  const { api, userId } = useSession();
  const toast = useToast();
  // The first page as last seen, at once (F.20); refreshed below.
  const [cached] = useState(() => viewCache.get<DraftsPage>(userId, "me-drafts")?.data);
  const [drafts, setDrafts] = useState<DraftSummary[]>(cached?.drafts ?? []);
  const [cursor, setCursor] = useState<string | null>(cached?.nextCursor ?? null);
  const [loading, setLoading] = useState(!cached);
  const listRef = useRef<FlatList<DraftSummary>>(null);
  const scroll = useScrollMemory(userId, "me-drafts", listRef);
  const { reduceMotion } = useTheme();
  useScrollSignal(toTop, () => listRef.current?.scrollToOffset({ offset: 0, animated: !reduceMotion }));
  const [refreshing, setRefreshing] = useState(false);
  const [pulls, setPulls] = useState(0);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(
    async (refresh: boolean) => {
      if (refresh) setRefreshing(true);
      setError(null);
      try {
        const r = await api.get<DraftsPage>("/api/me/drafts?limit=20");
        viewCache.set(userId, "me-drafts", r);
        setDrafts(r.drafts);
        setCursor(r.nextCursor);
      } catch (e) {
        setError(friendlyError(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [api, userId],
  );

  // Quietly again when the profile comes back into view (a draft saved or
  // published meanwhile): the list stays on screen while it loads.
  useEffect(() => {
    load(false);
  }, [load, reloadKey]);

  async function more() {
    if (!cursor || busy.current) return;
    busy.current = true;
    try {
      const r = await api.get<DraftsPage>(`/api/me/drafts?limit=20&cursor=${encodeURIComponent(cursor)}`);
      setDrafts((d) => [...d, ...r.drafts.filter((x) => !d.some((y) => y.id === x.id))]);
      setCursor(r.nextCursor);
    } catch {
      // Try again on the next scroll.
    } finally {
      busy.current = false;
    }
  }

  function confirmDelete(d: DraftSummary) {
    Alert.alert(DELETE_DRAFT_CONFIRM.title, DELETE_DRAFT_CONFIRM.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: DELETE_DRAFT_CONFIRM.confirm,
        style: "destructive",
        onPress: () =>
          api
            .del(`/api/me/drafts/${d.id}`)
            .then(() => {
              setDrafts((list) => list.filter((x) => x.id !== d.id));
              viewCache.update<DraftsPage>(userId, "me-drafts", (page) => (page ? { ...page, drafts: page.drafts.filter((x) => x.id !== d.id) } : page));
              toast("Draft deleted");
            })
            .catch((e) => toast(friendlyError(e))),
      },
    ]);
  }

  return (
    <FlatList
      ref={listRef}
      {...scroll}
      data={drafts}
      keyExtractor={(d) => d.id}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push(`/write?draft=${item.id}`)}
          onLongPress={() => confirmDelete(item)}
          accessibilityRole="button"
          accessibilityLabel={`${item.title || "Untitled"}, ${draftContext(item)}. Opens it in Write`}
          accessibilityActions={[{ name: "delete", label: "Delete draft" }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === "delete" && confirmDelete(item)}
          style={({ pressed }) => ({
            flexDirection: "row",
            gap: 8,
            paddingLeft: SPACE.screen,
            paddingRight: 4,
            paddingVertical: 14,
            backgroundColor: pressed ? c.sand : "transparent",
          })}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 18 }} numberOfLines={1}>
              {item.title || "Untitled"}
            </Txt>
            <Txt variant="meta">
              {draftContext(item)} · saved {formatTimeAgo(new Date(item.updatedAt))}
            </Txt>
            {item.excerpt ? (
              <Txt variant="small" tone="pencil" numberOfLines={2}>
                {item.excerpt}
              </Txt>
            ) : null}
          </View>
          <IconButton icon={IconTrash} label={`Delete draft ${item.title || "Untitled"}`} tone="pencil" onPress={() => confirmDelete(item)} />
        </Pressable>
      )}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule }} />}
      ListHeaderComponent={
        <>
          {header}
          <ScheduledList reloadKey={`${reloadKey ?? 0}.${pulls}`} onCount={setScheduledCount} onCancelled={() => void load(false)} />
          {drafts.length > 0 ? (
            <Txt variant="meta" style={{ paddingHorizontal: SPACE.screen, paddingTop: 12 }}>
              {DRAFTS_NOTE}
            </Txt>
          ) : null}
        </>
      }
      ListEmptyComponent={
        loading ? (
          <Loading />
        ) : error ? (
          <ErrorNote message={error} onRetry={() => load(false)} />
        ) : scheduledCount > 0 ? undefined : (
          <EmptyState
            title={DRAFTS_EMPTY.title}
            body={DRAFTS_EMPTY.body}
            action={<Button label={DRAFTS_EMPTY.action!} kind="secondary" onPress={() => router.push("/write")} />}
          />
        )
      }
      onEndReached={more}
      onEndReachedThreshold={0.6}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setPulls((n) => n + 1); void load(true); }} tintColor={c.pencil} />}
      contentContainerStyle={{ paddingBottom: 40 }}
    />
  );
}
