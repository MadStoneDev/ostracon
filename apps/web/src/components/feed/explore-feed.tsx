"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PullToRefresh from "react-simple-pull-to-refresh";
import { IconArrowUp, IconPencil } from "@tabler/icons-react";
import Post from "@/components/feed/single-post";
import { Tabs, tabId, tabPanelId } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { useCurrentAccount } from "@/components/account/current-account";
import MutedShade from "@/components/feed/post/muted-shade";
import { createClient } from "@/utils/supabase/client";
import type { FeedPage, FeedPost, FeedTab } from "@ostracon/shared/feeds";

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
  <div aria-hidden="true" className="w-full animate-pulse rounded-card-lg border border-rule bg-sheet p-[18px]">
    <div className="flex items-center gap-2.5">
      <div className="size-10 rounded-full bg-sand" />
      <div className="flex-1 space-y-2">
        <div className="h-3.5 w-1/4 rounded-pill bg-sand" />
        <div className="h-3 w-1/6 rounded-pill bg-sand" />
      </div>
    </div>
    <div className="mt-4 space-y-2.5">
      <div className="h-4 w-11/12 rounded-pill bg-sand" />
      <div className="h-4 w-3/4 rounded-pill bg-sand" />
    </div>
  </div>
);

/** What a feed card shows above the text: the story chapter or thread. */
function kickerFor(post: FeedPost): { label: string; href: string } | null {
  if (post.story) {
    return {
      label: post.story.chapter ? `${post.story.title} · Ch. ${post.story.chapter}` : post.story.title,
      href: `/story/${post.story.id}/${post.id}`,
    };
  }
  if (post.threadTitle) return { label: `Thread · ${post.threadTitle}`, href: `/post/${post.id}` };
  return null;
}

/**
 * Desktop only: "What do you need to put down?" at the top of the feed,
 * saying who you'd post as (Desktop.dc.html).
 */
function InlineComposer() {
  const { account } = useCurrentAccount();
  if (!account) return null;
  return (
    <Link
      href="/post/new"
      className="press-card hidden items-center gap-3 rounded-card-lg border border-rule bg-sheet px-4 py-3.5 hover:bg-sand/40 lg:flex"
    >
      <Avatar src={account.avatarUrl} name={account.username} size="md" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-reading text-[1.1875rem] text-pencil">What do you need to put down?</span>
        <span className="text-ui-xs text-pencil">Posting as @{account.username}</span>
      </span>
      <IconPencil size={20} className="shrink-0 text-pencil" aria-hidden="true" />
    </Link>
  );
}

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
      <div className="flex w-full flex-col gap-stack">
        <Tabs
          ariaLabel="Feed"
          idBase="feed"
          value={tab}
          onChange={switchTab}
          items={(["following", "discover"] as const).map((t) => ({ value: t, label: TAB_LABELS[t] }))}
          className="sticky top-16 z-10 -mx-gutter bg-paper/95 px-gutter backdrop-blur md:-mx-6 md:px-6 lg:top-0 lg:mx-0 lg:px-0"
        />

        <InlineComposer />

        <section
          role="tabpanel"
          id={tabPanelId("feed", tab)}
          aria-labelledby={tabId("feed", tab)}
          aria-busy={current.loading || undefined}
          className="flex flex-col gap-stack"
        >
          {tab === "following" && newPosts > 0 && (
            <Button
              variant="accent"
              size="sm"
              className="sticky top-32 z-10 self-center shadow-pop lg:top-16"
              onClick={() => {
                window.scrollTo({ top: 0, behavior: "smooth" });
                load("following", true);
              }}
            >
              <IconArrowUp aria-hidden="true" />
              {newPosts} new {newPosts === 1 ? "post" : "posts"}
            </Button>
          )}

          {!current.loaded && (
            <>
              <PostSkeleton />
              <PostSkeleton />
              <PostSkeleton />
              <span className="sr-only">Loading posts</span>
            </>
          )}

          {current.posts.map((post) => {
            const card = (
              <Post
                postId={post.id}
                avatar_url={post.author?.avatarUrl || ""}
                username={post.author?.username || ""}
                displayName={post.isAnonymous ? null : (post.author?.displayName ?? null)}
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
                postType={post.postType}
                kicker={kickerFor(post)}
                isOwnHint={post.isOwn}
                initialReactions={post.reactions}
                initialCommentCount={post.commentCount}
                initialUserCommented={post.viewerCommented}
              />
            );
            return (
              <div key={`${tab}-${post.id}`} className="w-full">
                {post.mutedTags.length > 0 ? (
                  <MutedShade labels={post.mutedTags}>{card}</MutedShade>
                ) : (
                  card
                )}
              </div>
            );
          })}

          {current.loaded && current.error && (
            <div role="alert" className="flex flex-col items-center gap-3 p-6 text-center">
              <p className="text-ui-lg">{current.error}</p>
              <Button variant="secondary" onClick={() => load(tab, current.posts.length === 0)}>
                Try again
              </Button>
            </div>
          )}

          {current.loaded && !current.error && current.posts.length > 0 && (
            <div ref={loadingRef} className="py-4 text-center text-ui text-pencil">
              {current.loading ? (
                <span>Loading more posts…</span>
              ) : !current.done ? (
                <Button variant="ghost" size="sm" onClick={loadMore}>
                  Load more posts
                </Button>
              ) : (
                <p>You&apos;re all caught up</p>
              )}
            </div>
          )}

          {current.loaded && !current.error && current.posts.length === 0 && (
            <div className="flex flex-col items-center gap-4 px-4 py-10 text-center">
              {tab === "following" ? (
                <>
                  <p className="max-w-sm font-reading text-body-sm text-pencil">
                    Nothing here yet. Follow people or join communities to fill your feed, or have a
                    look at Discover.
                  </p>
                  <Button variant="secondary" onClick={() => switchTab("discover")}>
                    Go to Discover
                  </Button>
                </>
              ) : (
                <>
                  <p className="font-reading text-body-sm text-pencil">No posts from the last week yet.</p>
                  <Button asChild variant="accent">
                    <Link href="/post/new">
                      <IconPencil aria-hidden="true" />
                      Write something
                    </Link>
                  </Button>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </PullToRefresh>
  );
}
