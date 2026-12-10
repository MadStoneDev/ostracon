"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PullToRefresh from "react-simple-pull-to-refresh";
import { IconArrowUp, IconPencil } from "@tabler/icons-react";
import Post from "@/components/feed/single-post";
import { Tabs, UNDER_TOP_BAR, tabId, tabPanelId } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { useCurrentAccount } from "@/components/account/current-account";
import MutedShade from "@/components/feed/post/muted-shade";
import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";
import { FEED_TAB_OPTIONS, HOT_TAB_NOTE, type FeedPage, type FeedPost, type FeedTab } from "@ostracon/shared/feeds";
import {
  appendPage,
  applyPending,
  newPostsLabel,
  receiveFirstPage,
  replaceWith,
  type FeedView,
} from "@ostracon/shared/feed-refresh";
import { isFresh, patchPostEverywhere, postKey, removePostEverywhere } from "@ostracon/shared/view-cache";
import {
  FRESH_MS,
  savedScroll,
  saveScroll,
  seedWebCache,
  useWebCached,
  webCache,
} from "@/lib/view-cache";

/**
 * The home feed: Following (newest first, with reposts by people you
 * follow), Hot (most reacted to and talked about in the last day) and
 * Discover (ranked). Pages come from the same JSON routes the apps use
 * (GET /api/feed/following, /hot, /discover), with a cursor. Every tab
 * comes from the cache at once and refreshes quietly (F.20,
 * src/lib/view-cache.ts); new posts never move the list, they wait behind
 * the "N new posts" pill.
 */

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

async function firstPage(tab: FeedTab): Promise<FeedView<FeedPost>> {
  const page = await fetchPage(tab, null);
  return replaceWith({ items: page.posts, cursor: page.nextCursor });
}

const feedKey = (tab: FeedTab) => `feed:${tab}`;

/** In the background: posts on screen update where they are, new ones wait behind the pill. */
const receive = (old: FeedView<FeedPost> | undefined, fresh: FeedView<FeedPost>) =>
  old ? receiveFirstPage(old, { items: fresh.items, cursor: fresh.cursor }) : fresh;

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
  const router = useRouter();
  const { otherAccounts } = useCurrentAccount();
  const signedIn = useMemo(
    () => [currentUserId, ...otherAccounts.map((a) => a.id)].filter((id, i, all) => all.indexOf(id) === i),
    [currentUserId, otherAccounts],
  );
  const [tab, setTab] = useState<FeedTab>(initialTab);
  const [liveCount, setLiveCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const loadingRef = useRef<HTMLDivElement>(null);
  const key = feedKey(tab);

  // Each tab from the cache at once (F.20), refreshed quietly.
  const feed = useWebCached<FeedView<FeedPost>>(currentUserId, key, () => firstPage(tab), { receive, signedIn });
  const view = feed.data;
  const loaded = view !== undefined;

  // The other tabs' first pages in the background, so the first switch is instant.
  useEffect(() => {
    if (!loaded) return;
    for (const { value: other } of FEED_TAB_OPTIONS) {
      if (other === tab) continue;
      const otherKey = feedKey(other);
      if (isFresh(webCache.get(currentUserId, otherKey), Date.now(), FRESH_MS) || webCache.isLoading(currentUserId, otherKey)) continue;
      webCache
        .dedupe(currentUserId, otherKey, async () => {
          const fresh = await firstPage(other);
          webCache.set(currentUserId, otherKey, receive(webCache.get<FeedView<FeedPost>>(currentUserId, otherKey)?.data, fresh));
          return fresh;
        })
        .catch(() => {});
    }
  }, [loaded, tab, currentUserId]);

  // Each tab keeps its own scroll position: remembered as you scroll, put
  // back when you return to the tab or to the feed (Back, the Home link).
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => saveScroll(currentUserId, key, window.scrollY));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [currentUserId, key]);
  const restoredFor = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || restoredFor.current === key) return;
    restoredFor.current = key;
    const y = savedScroll(currentUserId, key);
    // After the router's own scroll handling for this navigation.
    if (y !== undefined) requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
  }, [loaded, key, currentUserId]);

  const switchTab = (next: FeedTab) => {
    if (next === tab) return;
    saveScroll(currentUserId, key, window.scrollY);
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

  const { mutate } = feed;
  const cursor = view?.cursor ?? null;
  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore || moreError) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(tab, cursor);
      mutate((v) => (v ? appendPage(v, { items: page.posts, cursor: page.nextCursor }) : v));
    } catch (e) {
      setMoreError(e instanceof Error ? e.message : "Couldn't load posts");
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, moreError, tab, mutate]);

  // Infinite scroll.
  useEffect(() => {
    const el = loadingRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) void loadMore();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  // "New posts", Following: new posts from people you follow or in
  // communities you've joined (Realtime only sends rows you can read).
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
          if (relevant) setLiveCount((n) => n + 1);
        },
      )
      .subscribe();

    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [tab, supabase, currentUserId]);

  const handleDeletePost = useCallback(
    (id: string) => removePostEverywhere(webCache, currentUserId, id),
    [currentUserId],
  );

  /** Pull to refresh, or the pill with only Realtime news: the first page, shown now, at the top. */
  const refreshNow = useCallback(async () => {
    const fresh = await firstPage(tab);
    webCache.set(currentUserId, key, fresh);
    if (tab === "following") setLiveCount(0);
    setMoreError(null);
    saveScroll(currentUserId, key, 0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [tab, currentUserId, key]);

  const pillCount = Math.max(view?.newCount ?? 0, tab === "following" ? liveCount : 0);
  const showNew = () => {
    if (view?.pending && view.newCount >= liveCount) {
      feed.mutate((v) => (v ? applyPending(v) : v));
      setLiveCount(0);
      saveScroll(currentUserId, key, 0);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      void refreshNow().catch(() => {});
    }
  };

  /** Hover, focus or press on a card: its page gets this copy of the post, and its route warms up. */
  const warm = (post: FeedPost) => {
    seedWebCache(currentUserId, postKey(post.id), post);
    router.prefetch(`/post/${post.id}`);
  };

  const posts = view?.items ?? [];
  const label = newPostsLabel(pillCount);

  return (
    <>
    {/* The tabs sit right under the TopBar and stay put, outside the
        pull-to-refresh (which moves and clips what's inside it). */}
    <Tabs
      ariaLabel="Feed"
      idBase="feed"
      value={tab}
      onChange={switchTab}
      items={FEED_TAB_OPTIONS.map((t) => ({ value: t.value, label: t.label }))}
      className={cn(UNDER_TOP_BAR, tab === "hot" ? "mb-2" : "mb-stack")}
    />
    {tab === "hot" && <p className="mb-stack px-1 text-ui-xs text-pencil">{HOT_TAB_NOTE}</p>}
    <PullToRefresh onRefresh={refreshNow}>
      <div className="flex w-full flex-col gap-stack">
        <InlineComposer />

        <section
          role="tabpanel"
          id={tabPanelId("feed", tab)}
          aria-labelledby={tabId("feed", tab)}
          aria-busy={feed.fetching || undefined}
          className="flex flex-col gap-stack"
        >
          {label && (
            <Button
              variant="accent"
              size="sm"
              className="sticky top-[6.75rem] z-20 self-center shadow-pop lg:top-16"
              onClick={showNew}
            >
              <IconArrowUp aria-hidden="true" />
              {label}
            </Button>
          )}

          {!loaded && !feed.error && (
            <>
              <PostSkeleton />
              <PostSkeleton />
              <PostSkeleton />
              <span className="sr-only">Loading posts</span>
            </>
          )}

          {posts.map((post) => {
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
                onReactionsChange={(reactions) =>
                  patchPostEverywhere<FeedPost>(webCache, currentUserId, post.id, (p) => ({ ...p, reactions }))
                }
                initialCommentCount={post.commentCount}
                initialUserCommented={post.viewerCommented}
                visibility={post.visibility}
                extras={{
                  visibility: post.visibility,
                  editedAt: post.editedAt ?? null,
                  allowReposts: post.allowReposts !== false,
                  viewerReposted: !!post.viewerReposted,
                  quote: post.quote ?? null,
                }}
                repostedBy={post.repostedBy ?? null}
                onRepostedChange={(viewerReposted) =>
                  patchPostEverywhere<FeedPost>(webCache, currentUserId, post.id, (p) => ({ ...p, viewerReposted }))
                }
              />
            );
            return (
              <div
                key={`${tab}-${post.id}`}
                className="w-full"
                onPointerEnter={() => warm(post)}
                onPointerDown={() => warm(post)}
                onFocusCapture={() => warm(post)}
              >
                {post.mutedTags.length > 0 ? (
                  <MutedShade labels={post.mutedTags}>{card}</MutedShade>
                ) : (
                  card
                )}
              </div>
            );
          })}

          {!loaded && feed.error && (
            <div role="alert" className="flex flex-col items-center gap-3 p-6 text-center">
              <p className="text-ui-lg">{feed.error}</p>
              <Button variant="secondary" onClick={() => void feed.refresh()}>
                Try again
              </Button>
            </div>
          )}

          {loaded && posts.length > 0 && (
            <div ref={loadingRef} className="py-4 text-center text-ui text-pencil">
              {loadingMore ? (
                <span>Loading more posts…</span>
              ) : moreError ? (
                <div role="alert" className="flex flex-col items-center gap-3">
                  <p className="text-ui-lg text-ink">{moreError}</p>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setMoreError(null);
                    }}
                  >
                    Try again
                  </Button>
                </div>
              ) : view?.cursor ? (
                <Button variant="ghost" size="sm" onClick={() => void loadMore()}>
                  Load more posts
                </Button>
              ) : (
                <p>You&apos;re all caught up</p>
              )}
            </div>
          )}

          {loaded && posts.length === 0 && (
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
              ) : tab === "hot" ? (
                <p className="max-w-sm font-reading text-body-sm text-pencil">
                  Nothing&apos;s taking off right now. Posts people react to and talk about show up here.
                </p>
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
    </>
  );
}
