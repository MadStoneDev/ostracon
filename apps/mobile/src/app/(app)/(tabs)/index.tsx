import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { friendlyError } from "@/api/http";
import { postsApi, type FeedPost, type FeedTab } from "@/api/posts";
import { IconCompass, IconFeather } from "@/components/icons";
import { PostCard } from "@/components/PostCard";
import { TopBar } from "@/components/TopBar";
import { Button, EmptyState, ErrorNote, FadeIn, Loading, PressScale, Screen, Segmented, Txt } from "@/components/ui";
import { countsAsNewFollowingPost, mergePage } from "@/lib/post-view";
import { useSession } from "@/state/accounts";
import { useColors, useTheme } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { router } from "expo-router";

const TABS = [
  { value: "following" as const, label: "Following" },
  { value: "discover" as const, label: "Discover" },
];

/** Home: Following (newest first) and Discover (lightly ranked), with paging by cursor. */
export default function Feed() {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { api, supabase, userId } = useSession();
  const [tab, setTab] = useState<FeedTab | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCount, setNewCount] = useState(0);
  const list = useRef<FlatList<FeedPost>>(null);
  const requestId = useRef(0);

  const load = useCallback(
    async (which: FeedTab, mode: "first" | "refresh") => {
      const id = ++requestId.current;
      if (mode === "first") setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const page = await postsApi.feed(api, which, null);
        if (id !== requestId.current) return;
        setPosts(page.posts);
        setCursor(page.nextCursor);
        setNewCount(0);
      } catch (e) {
        if (id === requestId.current) setError(friendlyError(e));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [api],
  );

  // The tab to open: the last one picked, or the server's default.
  useEffect(() => {
    postsApi
      .getTab(api)
      .then((r) => setTab(r.tab))
      .catch(() => setTab("following"));
  }, [api]);

  useEffect(() => {
    if (tab) load(tab, "first");
  }, [tab, load]);

  // Following's "new posts" banner (Realtime INSERTs on fragments).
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
        if (countsAsNewFollowingPost(row, userId, following, communities)) setNewCount((n) => n + 1);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tab, supabase, userId]);

  async function more() {
    if (!tab || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await postsApi.feed(api, tab, cursor);
      setPosts((p) => mergePage(p, page.posts));
      setCursor(page.nextCursor);
    } catch {
      // Leave the cursor so the next scroll tries again.
    } finally {
      setLoadingMore(false);
    }
  }

  function pickTab(next: FeedTab) {
    setTab(next);
    setPosts([]);
    setCursor(null);
    postsApi.putTab(api, next).catch(() => {});
  }

  return (
    <Screen>
      <TopBar />
      <View style={{ paddingHorizontal: SPACE.screen, paddingVertical: 10 }}>
        <Segmented options={TABS} value={tab ?? "following"} onChange={pickTab} />
      </View>
      {newCount > 0 && tab === "following" ? (
        <FadeIn style={{ position: "absolute", top: 124, alignSelf: "center", zIndex: 2 }}>
          <PressScale
            onPress={() => {
              list.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
              load("following", "refresh");
            }}
            accessibilityRole="button"
            style={{ backgroundColor: c.ink, borderRadius: RADII.pill, paddingHorizontal: 16, height: 38, justifyContent: "center" }}
          >
            <Txt variant="small" tone="paper">
              {newCount === 1 ? "1 new post" : `${newCount} new posts`}
            </Txt>
          </PressScale>
        </FadeIn>
      ) : null}
      {loading && !posts.length ? (
        <Loading />
      ) : (
        <FlatList
          ref={list}
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              onRemoved={(id) => setPosts((p) => p.filter((x) => x.id !== id))}
              onAuthorHidden={(authorId) => setPosts((p) => p.filter((x) => x.author?.id !== authorId))}
            />
          )}
          contentContainerStyle={{ padding: SPACE.screen, paddingTop: 4, gap: SPACE.cardGap, flexGrow: 1 }}
          onEndReached={more}
          onEndReachedThreshold={0.6}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => {
                if (tab) load(tab, "refresh");
              }} tintColor={c.pencil} colors={[c.coral]} />
          }
          ListHeaderComponent={error ? <ErrorNote message={error} onRetry={() => tab && load(tab, "first")} /> : undefined}
          ListFooterComponent={loadingMore ? <Loading /> : undefined}
          ListEmptyComponent={
            error ? undefined : tab === "following" ? (
              <EmptyState
                icon={IconFeather}
                title="Nothing here yet"
                body="Follow people and join communities, and their posts show up here, newest first."
                action={<Button label="See Discover" kind="secondary" onPress={() => pickTab("discover")} />}
              />
            ) : (
              <EmptyState
                icon={IconCompass}
                title="Quiet for now"
                body="Recent public posts show up here. Why not write the first?"
                action={<Button label="Write" kind="coral" onPress={() => router.push("/write")} />}
              />
            )
          }
        />
      )}
    </Screen>
  );
}
