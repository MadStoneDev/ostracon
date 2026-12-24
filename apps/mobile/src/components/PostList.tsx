import { useCallback, useRef, useState, type ReactElement } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { loadPosts, type FeedPost } from "@/api/posts";
import { NewPostsPill } from "@/components/NewPostsPill";
import { PostCard } from "@/components/PostCard";
import { EmptyState, ErrorNote, Icon, Loading, Txt } from "@/components/ui";
import { useScrollSignal } from "@/hooks/useScrollSignal";
import { friendlyError } from "@/api/http";
import { useSession } from "@/state/accounts";
import { forgetScroll, useCached, useRevalidateOnFocus, useScrollMemory, viewCache } from "@/state/cache";
import { IconPinFilled } from "@/components/icons";
import { FONTS } from "@/theme/tokens";
import { PIN_COPY } from "@ostracon/shared/plus-perks";
import { appendPage, applyPending, receiveFirstPage, removeFromFeed, replaceWith, type FeedView } from "@ostracon/shared/feed-refresh";
import { useColors, useTheme } from "@/theme/theme";

const PAGE = 20;

export type IdPage = { ids: string[]; next: string | null };

/** Page-numbered id lists (profiles, communities) as cursor pages: the cursor is the next page number. */
export function byPageNumber(fetch: (page: number) => Promise<string[]>, size = PAGE) {
  return async (cursor: string | null): Promise<IdPage> => {
    const page = Number(cursor ?? 0) || 0;
    const ids = await fetch(page);
    return { ids, next: ids.length < size ? null : String(page + 1) };
  };
}

/**
 * Posts by id page (profile tabs, communities, tags), read as the account
 * so RLS hides what they can't see. NSFW posts are dropped without the
 * opt-in. Cached under `cacheKey` (F.20): shown at once when opened again,
 * refreshed quietly, new posts behind the pill, and the scroll position
 * kept. `pinned` (a profile, Ostracon+) goes first, each post once.
 */
export function PostList({
  cacheKey,
  fetchIds,
  header,
  empty,
  toTop: topSignal,
  pinned,
}: {
  /** Unique per list, e.g. `profile-posts:<username>`. Null while what it needs is loading. */
  cacheKey: string | null;
  fetchIds: (cursor: string | null) => Promise<IdPage>;
  header?: ReactElement;
  empty: { title: string; body?: string; action?: ReactElement };
  /** Going up scrolls the list to its top (your profile's avatar tapped again). */
  toTop?: number;
  /** Posts shown first under "Pinned", in this colour. Refreshed on their own. */
  pinned?: { cacheKey: string; fetchIds: () => Promise<string[]>; accent: string };
}) {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { supabase, userId, privateProfile } = useSession();
  const showNsfw = !!privateProfile?.show_nsfw;
  const [pulling, setPulling] = useState(false);
  const busy = useRef(false);
  const list = useRef<FlatList<FeedPost>>(null);
  const scroll = useScrollMemory(userId, `list:${cacheKey}`, list);

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const page = await fetchIds(cursor);
      const loaded = await loadPosts(supabase, page.ids, userId);
      return { items: loaded.filter((p) => showNsfw || !p.isNsfw), cursor: page.next };
    },
    [fetchIds, supabase, userId, showNsfw],
  );

  const feed = useCached<FeedView<FeedPost>>(userId, cacheKey, async () => replaceWith(await fetchPage(null)), {
    receive: (old, fresh) => (old ? receiveFirstPage(old, { items: fresh.items, cursor: fresh.cursor }) : fresh),
  });
  useRevalidateOnFocus(userId, cacheKey, feed.refresh);
  const view = feed.data;

  // Kept as a feed of its own (F.20's helpers then patch and remove its
  // posts like any other's); a refresh replaces it.
  const pinKey = pinned?.cacheKey ?? null;
  const pins = useCached<FeedView<FeedPost>>(userId, pinKey, async () => {
    const ids = pinned ? await pinned.fetchIds() : [];
    const loaded = await loadPosts(supabase, ids, userId);
    return replaceWith({ items: loaded.filter((p) => showNsfw || !p.isNsfw), cursor: null });
  });
  useRevalidateOnFocus(userId, pinKey, pins.refresh, 0);
  const pinnedPosts = pinned ? (pins.data?.items ?? []) : [];
  const pinnedIds = new Set(pinnedPosts.map((p) => p.id));
  const items = pinnedIds.size ? [...pinnedPosts, ...(view?.items ?? []).filter((p) => !pinnedIds.has(p.id))] : (view?.items ?? []);

  const toTop = () => {
    if (cacheKey) forgetScroll(userId, `list:${cacheKey}`);
    list.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
  };

  useScrollSignal(topSignal, toTop);

  async function pull() {
    if (!cacheKey) return;
    setPulling(true);
    try {
      const [page] = await Promise.all([fetchPage(null), pins.refresh()]);
      viewCache.set(userId, cacheKey, replaceWith(page));
      toTop();
    } catch {
      // Keep what's on screen.
    } finally {
      setPulling(false);
    }
  }

  async function more() {
    if (!view?.cursor || busy.current) return;
    busy.current = true;
    try {
      const page = await fetchPage(view.cursor);
      feed.mutate((v) => (v ? appendPage(v, page) : v));
    } catch {
      // Try again on the next scroll.
    } finally {
      busy.current = false;
    }
  }

  const remove = (keep: (p: FeedPost) => boolean) => {
    feed.mutate((v) => (v ? removeFromFeed(v, keep) : v));
    pins.mutate((v) => (v ? removeFromFeed(v, keep) : v));
  };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={list}
        {...scroll}
        data={items}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <>
            {pinnedIds.has(item.id) ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
                <Icon icon={IconPinFilled} size={14} color={pinned!.accent} />
                <Txt variant="small" style={{ fontFamily: FONTS.sansSemibold, fontSize: 12, color: pinned!.accent }}>
                  {PIN_COPY.label}
                </Txt>
              </View>
            ) : null}
            <PostCard post={item} onRemoved={(id) => remove((x) => x.id !== id)} onAuthorHidden={(a) => remove((x) => x.author?.id !== a)} />
          </>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !view ? (
            feed.error ? (
              <ErrorNote message={friendlyError(feed.error)} onRetry={() => void feed.refresh()} />
            ) : (
              <Loading />
            )
          ) : (
            <EmptyState title={empty.title} body={empty.body} action={empty.action} />
          )
        }
        onEndReached={more}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void pull()} tintColor={c.pencil} />}
        contentContainerStyle={{ paddingBottom: 40 }}
      />
      <NewPostsPill
        count={view?.newCount ?? 0}
        onPress={() => {
          feed.mutate((v) => (v ? applyPending(v) : v));
          toTop();
        }}
      />
    </View>
  );
}
