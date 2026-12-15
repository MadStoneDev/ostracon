import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { friendlyError } from "@/api/http";
import { IconBookmark } from "@/components/icons";
import { Tag } from "@/components/PostBits";
import { TopBar } from "@/components/TopBar";
import { EmptyState, ErrorNote, Icon, Loading, PressScale, Screen, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { viewCache } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import {
  SAVED_COPY,
  savedCardText,
  savedCountLabel,
  savedEmptyText,
  savedMeta,
  type SavedItem,
  type SavedPage,
} from "@ostracon/shared/saved";

const PAGE = "/api/me/saved?limit=20";
/** Pages of only hidden or deleted posts to skip before showing what's left. */
const MAX_EMPTY_PAGES = 4;

/** The server's count of every saved post you can see (null from an older server or cache). */
function totalOf(page: SavedPage | undefined): number | null {
  return typeof page?.total === "number" ? page.total : null;
}

/**
 * Saved (the website's /profile/saved, F.27): the posts and chapters you
 * saved from a post's "…" menu, most recently saved first
 * (GET /api/me/saved). Each card shows the title (or the start of the
 * text), a preview, who wrote it, the reading time and when you saved it;
 * a post behind a content warning shows the warning instead. Unsave from the
 * post's menu; the list reads again when you come back. The count is the
 * server's total across every page, not what's loaded so far.
 */
export default function Saved() {
  const c = useColors();
  const { api, userId } = useSession();
  const [cached] = useState(() => viewCache.get<SavedPage>(userId, "me-saved")?.data);
  const [items, setItems] = useState<SavedItem[]>(cached?.items ?? []);
  const [cursor, setCursor] = useState<string | null>(cached?.nextCursor ?? null);
  const [total, setTotal] = useState<number | null>(totalOf(cached));
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  // A page can come back empty (its posts were deleted or are hidden from
  // you) with more after it: go on to the next, a few pages at most.
  const fetchPage = useCallback(
    async (from: string | null) => {
      const url = (c: string | null) => (c ? `${PAGE}&cursor=${encodeURIComponent(c)}` : PAGE);
      let r = await api.get<SavedPage>(url(from));
      for (let i = 0; i < MAX_EMPTY_PAGES && r.items.length === 0 && r.nextCursor; i++) {
        r = await api.get<SavedPage>(url(r.nextCursor));
      }
      return r;
    },
    [api],
  );

  const load = useCallback(
    async (refresh: boolean) => {
      if (refresh) setRefreshing(true);
      setError(null);
      try {
        const r = await fetchPage(null);
        viewCache.set(userId, "me-saved", r);
        setItems(r.items);
        setCursor(r.nextCursor);
        setTotal(totalOf(r));
      } catch (e) {
        setError(friendlyError(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchPage, userId],
  );

  // Again each time it comes into view (something saved or unsaved meanwhile).
  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load]),
  );

  async function more() {
    if (!cursor || busy.current) return;
    busy.current = true;
    try {
      const r = await fetchPage(cursor);
      setItems((list) => [...list, ...r.items.filter((x) => !list.some((y) => y.postId === x.postId))]);
      setCursor(r.nextCursor);
      if (totalOf(r) !== null) setTotal(totalOf(r));
    } catch {
      // Try again on the next scroll.
    } finally {
      busy.current = false;
    }
  }

  const header = (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: SPACE.screen, paddingTop: 16, paddingBottom: 8 }}>
      <View style={{ padding: 12, borderRadius: RADII.card, backgroundColor: c.coralTint }}>
        <Icon icon={IconBookmark} size={26} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="label">{SAVED_COPY.label}</Txt>
        <Txt variant="title" accessibilityRole="header">
          {SAVED_COPY.title}
        </Txt>
        {!loading ? <Txt variant="meta">{savedCountLabel(total ?? items.length)}</Txt> : null}
      </View>
    </View>
  );

  return (
    <Screen>
      <TopBar back title={SAVED_COPY.link} search={false} />
      {loading ? (
        <Loading />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.postId}
          contentContainerStyle={{ paddingBottom: 48 }}
          ListHeaderComponent={
            <>
              {header}
              {error ? <ErrorNote message={error} onRetry={() => load(true)} /> : null}
            </>
          }
          ListEmptyComponent={
            error ? undefined : (
              <View style={{ marginHorizontal: SPACE.screen, marginTop: 8, borderRadius: RADII.card, backgroundColor: c.sand, paddingVertical: 32 }}>
                <EmptyState icon={IconBookmark} title={savedEmptyText({ total: total ?? 0, hasMore: !!cursor })} />
              </View>
            )
          }
          renderItem={({ item }) => <SavedCard item={item} />}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          onEndReached={more}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={c.pencil} />}
        />
      )}
    </Screen>
  );
}

function SavedCard({ item }: { item: SavedItem }) {
  const c = useColors();
  const card = savedCardText(item);
  const meta = savedMeta(item);
  return (
    <PressScale
      onPress={() => router.push(`/post/${item.postId}`)}
      accessibilityRole="link"
      accessibilityLabel={[card.heading, card.covered ? card.preview : null, meta, item.isNsfw ? SAVED_COPY.nsfw : null].filter(Boolean).join(", ")}
      containerStyle={{ marginHorizontal: SPACE.screen }}
      style={{ gap: 4, padding: 16, borderRadius: RADII.card, borderWidth: 1, borderColor: c.rule, backgroundColor: c.sheet }}
    >
      <Txt style={{ fontFamily: FONTS.serifSemibold, fontSize: 18, lineHeight: 23 }} numberOfLines={2}>
        {card.heading}
      </Txt>
      {card.preview ? (
        <Txt variant="small" tone="pencil" numberOfLines={2} style={card.covered ? { fontStyle: "italic" } : undefined}>
          {card.preview}
        </Txt>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
        <Txt variant="meta">{meta}</Txt>
        {item.isNsfw ? <Tag label={SAVED_COPY.nsfw} solid /> : null}
      </View>
    </PressScale>
  );
}
