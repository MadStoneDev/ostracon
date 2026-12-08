"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PullToRefresh from "react-simple-pull-to-refresh";
import { IconSquareRoundedPlus } from "@tabler/icons-react";
import Post from "@/components/feed/single-post";
import MutedShade from "@/components/feed/post/muted-shade";
import { createClient } from "@/utils/supabase/client";
import type { FeedPage, FeedPost, FeedTab } from "@/lib/feeds";

/**
 * The home feed: Following (newest first, with a "new posts" banner) and
 * Discover (ranked). Pages come from the same JSON routes the apps use
 * (GET /api/feed/following, /api/feed/discover), with a cursor.
 */

type TabState = {
  posts: FeedPost[];
  cursor: string | null;
  done: boolean;
  loaded: boolean;
  loading: boolean;
  error: string | null;
};

const EMPTY: TabState = {
  posts: [],
  cursor: null,
  done: false,
  loaded: false,
  loading: false,
  error: null,
};

const TAB_LABELS: Record<FeedTab, string> = { following: "Following", discover: "Discover" };

const PostSkeleton = () => (
  <div className="w-full border-b border-dark/10 dark:border-light/10 py-4 animate-pulse">
    <div className="flex items-center space-x-3">
      <div className="rounded-full bg-gray-200 dark:bg-gray-700 h-10 w-10"></div>
      <div className="flex-1 space-y-2">
        <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4"></div>
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/5"></div>
      </div>
    </div>
    <div className="space-y-2 mt-4">
      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4"></div>
      <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

async function fetchPage(tab: FeedTab, cursor: string | null): Promise<FeedPage> {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const res = await fetch(`/api/feed/${tab}${qs}`, { cache: "no-store" });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || "Couldn't load posts");
  }
  return res.json();
}

export default function ExploreFeed({
  initialTab,
  blur = true,
  currentUserId,
}: {
  initialTab: FeedTab;
  blur?: boolean;
  currentUserId: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<FeedTab>(initialTab);
  const [feeds, setFeeds] = useState<Record<FeedTab, TabState>>({
    following: EMPTY,
    discover: EMPTY,
  });
  const [newPosts, setNewPosts] = useState(0);
  const loadingRef = useRef<HTMLDivElement>(null);
  // Guards against double loads (observer + button) for the same tab.
  const inFlight = useRef<Record<FeedTab, boolean>>({ following: false, discover: false });

  const current = feeds[tab];
  // The latest state for load() (setState updaters may run later).
  const feedsRef = useRef(feeds);
  feedsRef.current = feeds;

  const load = useCallback(
    async (which: FeedTab, reset: boolean) => {
      if (inFlight.current[which]) return;
      inFlight.current[which] = true;
      const cursor = reset ? null : feedsRef.current[which].cursor;
      setFeeds((prev) => ({
        ...prev,
        [which]: { ...prev[which], loading: true, error: null },
      }));
      try {
        const page = await fetchPage(which, cursor);
        setFeeds((prev) => {
          const before = reset ? [] : prev[which].posts;
          const seen = new Set(before.map((p) => p.id));
          // Discover scores can move between pages: never show a post twice.
          const merged = [...before, ...page.posts.filter((p) => !seen.has(p.id))];
          return {
            ...prev,
            [which]: {
              posts: merged,
              cursor: page.nextCursor,
              done: !page.nextCursor,
              loaded: true,
              loading: false,
              error: null,
            },
          };
        });
        if (reset && which === "following") setNewPosts(0);
      } catch (e) {
        setFeeds((prev) => ({
          ...prev,
          [which]: {
            ...prev[which],
            loaded: true,
            loading: false,
            error: e instanceof Error ? e.message : "Couldn't load posts",
          },
        }));
      } finally {
        inFlight.current[which] = false;
      }
    },
    [],
  );

  // First page of the open tab.
  useEffect(() => {
    if (!feeds[tab].loaded && !feeds[tab].loading) load(tab, true);
  }, [tab, feeds, load]);

  const switchTab = (next: FeedTab) => {
    if (next === tab) return;
    setTab(next);
    // Shallow: the URL follows the tab without reloading the page.
    window.history.replaceState(null, "", `/explore?tab=${next}`);
    // Remember it for next time (best effort).
    fetch("/api/feed/tab", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tab: next }),
    }).catch(() => {});
  };

  const loadMore = useCallback(() => {
    const state = feeds[tab];
    if (state.loading || state.done || !state.loaded || state.error) return;
    load(tab, false);
  }, [feeds, tab, load]);

  // Infinite scroll.
  useEffect(() => {
    const el = loadingRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  // "New posts" banner, Following only: new posts from people you follow or
  // in communities you've joined (Realtime only sends rows you can read).
  useEffect(() => {
    if (tab !== "following") return;
    let alive = true;
    let following = new Set<string>();
    let communities = new Set<string>();
    Promise.all([
      supabase.from("follows").select("following_id").eq("follower_id", currentUserId),
      supabase
        .from("community_members")
        .select("community_id, show_in_feed")
        .eq("user_id", currentUserId),
    ]).then(([f, m]) => {
      if (!alive) return;
      following = new Set((f.data ?? []).map((r) => r.following_id as string));
      communities = new Set(
        (m.data ?? [])
          .filter((r) => r.show_in_feed !== false)
          .map((r) => r.community_id as string),
      );
    });

    const channel = supabase
      .channel(`home-following-${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "fragments" },
        (payload) => {
          const p = payload.new as {
            user_id?: string;
            community_id?: string | null;
            is_draft?: boolean;
            published_at?: string | null;
            visibility?: string | null;
            deleted_at?: string | null;
          };
          if (p.is_draft || !p.published_at || p.deleted_at) return;
          if (Date.parse(p.published_at) > Date.now() + 60_000) return; // scheduled
          if (p.visibility === "ghost" || p.user_id === currentUserId) return;
          const relevant =
            (p.user_id && following.has(p.user_id)) ||
            (p.community_id && communities.has(p.community_id));
          if (relevant) setNewPosts((n) => n + 1);
        },
      )
      .subscribe();

    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [tab, supabase, currentUserId]);

  const handleDeletePost = useCallback(
    (id: string) => {
      setFeeds((prev) => ({
        ...prev,
        [tab]: { ...prev[tab], posts: prev[tab].posts.filter((p) => p.id !== id) },
      }));
    },
    [tab],
  );

  const refresh = useCallback(async () => {
    await load(tab, true);
  }, [load, tab]);

  return (
    <PullToRefresh onRefresh={refresh}>
      <div className="flex flex-col items-center w-full space-y-3 z-0">
        <nav className="flex gap-4 w-full px-2" role="tablist" aria-label="Feed">
          {(["following", "discover"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => switchTab(t)}
              className={`pb-1 transition-colors ${
                tab === t
                  ? "font-bold border-b-2 border-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </nav>

        {tab === "following" && newPosts > 0 && (
          <button
            onClick={() => {
              window.scrollTo({ top: 0, behavior: "smooth" });
              load("following", true);
            }}
            className="sticky top-[72px] z-10 px-4 py-2 bg-primary text-white rounded-full shadow-lg hover:bg-primary/90 transition-colors text-sm font-medium"
          >
            {newPosts} new {newPosts === 1 ? "post" : "posts"}
          </button>
        )}

        {!current.loaded && (
          <>
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </>
        )}

        {current.posts.map((post) => {
          const card = (
            <Post
              postId={post.id}
              avatar_url={post.author?.avatarUrl || ""}
              username={post.author?.username || ""}
              title={post.title || ""}
              content={post.content}
              nsfw={post.isNsfw}
              commentsAllowed={post.commentsOpen}
              reactionsAllowed={post.reactionsOpen}
              blur={blur}
              timestamp={post.publishedAt}
              groupId={post.community?.id ?? null}
              groupName={post.community?.name || ""}
              authorId={post.author?.id || ""}
              contentWarning={post.contentWarning}
              onDelete={handleDeletePost}
              initialLikeCount={post.likeCount}
              initialCommentCount={post.commentCount}
              initialUserLiked={post.viewerLiked}
              initialUserCommented={post.viewerCommented}
            />
          );
          return (
            <article key={`${tab}-${post.id}`} className="w-full">
              {post.mutedTags.length > 0 ? (
                <MutedShade labels={post.mutedTags}>{card}</MutedShade>
              ) : (
                card
              )}
            </article>
          );
        })}

        {current.loaded && current.error && (
          <div className="p-4 text-center">
            <p className="mb-4">{current.error}</p>
            <button
              onClick={() => load(tab, current.posts.length === 0)}
              className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary/80 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {current.loaded && !current.error && current.posts.length > 0 && (
          <div ref={loadingRef} className="py-4 text-center">
            {current.loading ? (
              <span className="text-sm opacity-70">Loading more posts...</span>
            ) : !current.done ? (
              <button
                onClick={loadMore}
                className="px-4 py-2 text-sm bg-gray-100 dark:bg-gray-800 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              >
                Load more posts
              </button>
            ) : (
              <p className="text-gray-500 text-sm">You&apos;re all caught up</p>
            )}
          </div>
        )}

        {current.loaded && !current.error && current.posts.length === 0 && (
          <div className="p-8 text-center">
            {tab === "following" ? (
              <>
                <p className="text-gray-500 mb-4">
                  Nothing here yet. Follow people or join communities to fill your feed, or have a
                  look at Discover.
                </p>
                <button
                  type="button"
                  onClick={() => switchTab("discover")}
                  className="px-4 py-2 rounded-full border border-dark dark:border-light hover:bg-dark dark:hover:bg-light hover:text-light dark:hover:text-dark transition-all"
                >
                  Go to Discover
                </button>
              </>
            ) : (
              <>
                <p className="text-gray-500 mb-4">No posts from the last week yet.</p>
                <Link
                  href="/post/new"
                  className="my-6 px-4 py-2 inline-flex gap-2 justify-center items-center rounded-full hover:bg-dark dark:hover:bg-light border border-dark dark:border-light hover:text-light dark:hover:text-dark transition-all duration-300 ease-in-out"
                >
                  <IconSquareRoundedPlus size={24} />
                  Write something
                </Link>
              </>
            )}
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}
