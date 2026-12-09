import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { loadPosts, type FeedPost } from "@/api/posts";
import { PostCard } from "@/components/PostCard";
import { EmptyState, ErrorNote, Loading } from "@/components/ui";
import { friendlyError } from "@/api/http";
import { mergePage } from "@/lib/post-view";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";

const PAGE = 20;

/**
 * Posts by id page (profiles, communities, tags), read as the account so
 * RLS hides what they can't see. NSFW posts are dropped without the opt-in.
 */
export function PostList({
  fetchIds,
  header,
  empty,
}: {
  fetchIds: (page: number) => Promise<string[]>;
  header?: ReactElement;
  empty: { title: string; body?: string };
}) {
  const c = useColors();
  const { supabase, userId, privateProfile } = useSession();
  const showNsfw = !!privateProfile?.show_nsfw;
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [page, setPage] = useState(0);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const fetchPage = useCallback(
    async (n: number) => {
      const ids = await fetchIds(n);
      const loaded = await loadPosts(supabase, ids, userId);
      return { posts: loaded.filter((p) => showNsfw || !p.isNsfw), done: ids.length < PAGE };
    },
    [fetchIds, supabase, userId, showNsfw],
  );

  const reload = useCallback(
    async (refresh: boolean) => {
      if (refresh) setRefreshing(true);
      setError(null);
      try {
        const r = await fetchPage(0);
        setPosts(r.posts);
        setDone(r.done);
        setPage(0);
      } catch (e) {
        setError(friendlyError(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    reload(false);
  }, [reload]);

  async function more() {
    if (done || busy.current || loading) return;
    busy.current = true;
    try {
      const r = await fetchPage(page + 1);
      setPosts((p) => mergePage(p, r.posts));
      setDone(r.done);
      setPage(page + 1);
    } catch {
      // Try again on the next scroll.
    } finally {
      busy.current = false;
    }
  }

  return (
    <FlatList
      data={posts}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => (
        <PostCard post={item} onRemoved={(id) => setPosts((p) => p.filter((x) => x.id !== id))} onAuthorHidden={(a) => setPosts((p) => p.filter((x) => x.author?.id !== a))} />
      )}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={loading ? <Loading /> : error ? <ErrorNote message={error} onRetry={() => reload(false)} /> : <EmptyState title={empty.title} body={empty.body} />}
      onEndReached={more}
      onEndReachedThreshold={0.6}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload(true)} tintColor={c.pencil} />}
      contentContainerStyle={{ paddingBottom: 40 }}
    />
  );
}
