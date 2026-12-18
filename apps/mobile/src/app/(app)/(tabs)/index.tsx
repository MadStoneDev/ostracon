import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { friendlyError } from "@/api/http";
import { postsApi, type FeedPost, type FeedTab } from "@/api/posts";
import { IconCompass, IconFeather, IconFlame } from "@/components/icons";
import { NewPostsPill } from "@/components/NewPostsPill";
import { PostSkeleton } from "@/components/PostBits";
import { PostCard } from "@/components/PostCard";
import { TopBar } from "@/components/TopBar";
import { Button, EmptyState, ErrorNote, Loading, Screen, TabStrip, Txt } from "@/components/ui";
import { FEED_EMPTY, FEED_END_NOTE, FEED_TAB_OPTIONS, HOT_TAB_NOTE, isFeedTab } from "@ostracon/shared/feeds";
import { countsAsNewFollowingPost } from "@/lib/post-view";
import { useSession } from "@/state/accounts";
import { forgetScroll, prefetch, useCached, useRevalidateOnFocus, useScrollMemory, viewCache } from "@/state/cache";
import { evictSensitive } from "@ostracon/shared/view-cache";
import {
  appendPage,
  applyPending,
  receiveFirstPage,
  removeFromFeed,
  replaceWith,
  type FeedView,
} from "@ostracon/shared/feed-refresh";
import { useColors, useTheme } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";


const TAB_KEY = "feed-tab";
const feedKey = (tab: FeedTab) => `feed:${tab}`;

/** A page of a tab. Posts in it marked Sensitive since Hot was loaded leave Hot's cached copy (F.36). */
async function loadFeed(...args: Parameters<typeof postsApi.feed>) {
  const page = await postsApi.feed(...args);
  evictSensitive(viewCache, page.posts);
  return page;
}

/**
 * Home: Following (newest first; people and joined communities), Hot (most
 * reacted to and talked about in the last 24 hours) and Discover (lightly
 * ranked), paged by cursor. Every tab comes from the cache at once and refresh quietly
 * (F.20); each keeps its own list mounted, so switching back keeps its
 * scroll position. New posts never move the list: they wait behind the
 * "N new posts" pill.
 */
export default function Feed() {
  const { api, userId } = useSession();
  // The tab to open: the last one picked (cached), else the server's default.
  const saved = useCached<FeedTab>(userId, TAB_KEY, () => postsApi.getTab(api).then((r) => r.tab), { maxAge: 10 * 60_000 });
  // A link can open a tab (/?tab=discover, as the website's /explore?tab=discover).
  const { tab: linked } = useLocalSearchParams<{ tab?: string }>();
  const [picked, setPicked] = useState<FeedTab | null>(isFeedTab(linked) ? linked : null);
  const tab: FeedTab | null = picked ?? saved.data ?? (saved.loading ? null : "following");
  const [visited, setVisited] = useState<FeedTab[]>([]);
  if (tab && !visited.includes(tab)) setVisited([...visited, tab]);

  // Once a tab has loaded, fetch the other tabs' first pages in the
  // background, so the first switch is instant too.
  const firstLoaded = useCallback(
    (which: FeedTab) => {
      for (const { value: other } of FEED_TAB_OPTIONS) {
        if (other === which) continue;
        prefetch(userId, feedKey(other), async () => {
          const page = await loadFeed(api, other, null);
          const old = viewCache.get<FeedView<FeedPost>>(userId, feedKey(other))?.data;
          const fresh = { items: page.posts, cursor: page.nextCursor };
          return old ? receiveFirstPage(old, fresh) : replaceWith(fresh);
        });
      }
    },
    [api, userId],
  );

  function pickTab(next: FeedTab) {
    setPicked(next);
    viewCache.set(userId, TAB_KEY, next);
    postsApi.putTab(api, next).catch(() => {});
  }

  return (
    <Screen>
      <TopBar title="Feed" divider={false} />
      {/* Feed.dc.html: underline tabs under the top bar. */}
      <TabStrip options={FEED_TAB_OPTIONS} value={tab ?? "following"} onChange={pickTab} />
      {!tab ? <Loading /> : null}
      {visited.map((t) => (
        <View key={t} style={{ flex: 1, display: t === tab ? "flex" : "none" }}>
          <FeedTabList tab={t} active={t === tab} onLoaded={firstLoaded} onSeeDiscover={() => pickTab("discover")} />
        </View>
      ))}
    </Screen>
  );
}

function FeedTabList({
  tab,
  active,
  onLoaded,
  onSeeDiscover,
}: {
  tab: FeedTab;
  active: boolean;
  onLoaded: (tab: FeedTab) => void;
  onSeeDiscover: () => void;
}) {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { api, supabase, userId } = useSession();
  const key = feedKey(tab);
  const list = useRef<FlatList<FeedPost>>(null);
  const scroll = useScrollMemory(userId, key, list);
  const [pulling, setPulling] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [liveCount, setLiveCount] = useState(0);

  const feed = useCached<FeedView<FeedPost>>(
    userId,
    key,
    async () => {
      const page = await loadFeed(api, tab, null);
      return replaceWith({ items: page.posts, cursor: page.nextCursor });
    },
    // In the background: posts on screen update where they are, new ones wait.
    { receive: (old, fresh) => (old ? receiveFirstPage(old, { items: fresh.items, cursor: fresh.cursor }) : fresh) },
  );
  useRevalidateOnFocus(userId, active ? key : null, feed.refresh);
  const view = feed.data;

  const loadedOnce = useRef(false);
  useEffect(() => {
    if (view && !loadedOnce.current) {
      loadedOnce.current = true;
      onLoaded(tab);
    }
  }, [view, onLoaded, tab]);

  const toTop = useCallback(() => {
    forgetScroll(userId, key);
    list.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
  }, [userId, key, reduceMotion]);

  /** Pull to refresh, or the pill with only Realtime news: the first page, shown now. */
  const refreshNow = useCallback(async () => {
    const page = await loadFeed(api, tab, null);
    viewCache.set(userId, key, replaceWith({ items: page.posts, cursor: page.nextCursor }));
    setLiveCount(0);
  }, [api, tab, userId, key]);

  async function pull() {
    setPulling(true);
    try {
      await refreshNow();
      toTop();
    } catch {
      // Keep what's on screen.
    } finally {
      setPulling(false);
    }
  }

  async function showNew() {
    if (view?.pending && view.newCount >= liveCount) {
      feed.mutate((v) => (v ? applyPending(v) : v));
      setLiveCount(0);
    } else {
      await refreshNow().catch(() => {});
    }
    toTop();
  }

  async function more() {
    if (!view?.cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(false);
    try {
      const page = await loadFeed(api, tab, view.cursor);
      feed.mutate((v) => (v ? appendPage(v, { items: page.posts, cursor: page.nextCursor }) : v));
    } catch {
      // Leave the cursor so the next scroll tries again.
      setMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  // Following: new posts from people you follow, live (Realtime INSERTs).
  useEffect(() => {
    if (tab !== "following") return;
    let following = new Set<string>();
    let communities = new Set<string>();
    Promise.all([
      supabase.from("follows").select("following_id").eq("follower_id", userId),
      supabase.from("community_members").select("community_id, show_in_feed").eq("user_id", userId),
    ]).then(([f, m]) => {
      following = new Set(((f.data ?? []) as { following_id: string }[]).map((r) => r.following_id));
      communities = new Set(
        ((m.data ?? []) as { community_id: string; show_in_feed: boolean | null }[])
          .filter((r) => r.show_in_feed !== false)
          .map((r) => r.community_id),
      );
    });
    const channel = supabase
      .channel(`feed-new:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "fragments" }, (payload) => {
        const row = payload.new as Parameters<typeof countsAsNewFollowingPost>[0];
        if (countsAsNewFollowingPost(row, userId, following, communities)) setLiveCount((n) => n + 1);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tab, supabase, userId]);

  if (!view) {
    if (feed.error) return <ErrorNote message={friendlyError(feed.error)} onRetry={() => void feed.refresh()} />;
    // The first page: card shapes, as on the web.
    return (
      <View style={{ padding: SPACE.screen, paddingTop: 4, gap: SPACE.cardGap }} accessibilityLabel="Loading posts">
        <PostSkeleton />
        <PostSkeleton />
        <PostSkeleton />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <NewPostsPill count={Math.max(view.newCount, liveCount)} onPress={showNew} />
      <FlatList
        ref={list}
        {...scroll}
        data={view.items}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onRemoved={(id) => feed.mutate((v) => (v ? removeFromFeed(v, (x) => x.id !== id) : v))}
            onAuthorHidden={(authorId) => feed.mutate((v) => (v ? removeFromFeed(v, (x) => x.author?.id !== authorId) : v))}
          />
        )}
        ListHeaderComponent={
          tab === "hot" ? (
            <Txt variant="meta" style={{ paddingHorizontal: 2, paddingTop: 6 }}>
              {HOT_TAB_NOTE}
            </Txt>
          ) : undefined
        }
        contentContainerStyle={{ padding: SPACE.screen, paddingTop: 4, gap: SPACE.cardGap, flexGrow: 1 }}
        onEndReached={more}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={c.pencil} colors={[c.coral]} />}
        ListFooterComponent={
          loadingMore ? (
            <Loading />
          ) : moreError ? (
            <ErrorNote message="Couldn't load more posts." onRetry={more} />
          ) : view.items.length > 0 && !view.cursor ? (
            <Txt variant="meta" style={{ textAlign: "center", paddingVertical: 16 }}>
              {FEED_END_NOTE}
            </Txt>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            icon={tab === "following" ? IconFeather : tab === "hot" ? IconFlame : IconCompass}
            title={FEED_EMPTY[tab].title}
            body={FEED_EMPTY[tab].body}
            action={
              FEED_EMPTY[tab].action.to === "write" ? (
                <Button label={FEED_EMPTY[tab].action.label} kind="coral" onPress={() => router.push("/write")} />
              ) : (
                <Button label={FEED_EMPTY[tab].action.label} kind="secondary" onPress={onSeeDiscover} />
              )
            }
          />
        }
      />
    </View>
  );
}
