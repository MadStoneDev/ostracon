// Copied from the web app (apps/web/src/lib/feeds.ts). Keep in step with it.
/**
 * The home feeds (migration 008). Following: newest first from people you
 * follow, communities you've joined and yourself. Discover: recent public
 * posts ranked lightly by engagement and freshness. Both page with an opaque
 * cursor (never an offset). Import-free for `node --test`; safe in the
 * browser.
 */

import type { ReactionSummary } from "@ostracon/shared/reactions";

export const FEED_TABS = ["following", "discover"] as const;
export type FeedTab = (typeof FEED_TABS)[number];

export const FEED_PAGE_SIZE = 20;
export const FEED_MAX_PAGE_SIZE = 50;

/** Follow this many people, or join one community, and Following is the default. */
export const FOLLOWING_DEFAULT_MIN_FOLLOWS = 5;
export const FOLLOWING_DEFAULT_MIN_COMMUNITIES = 1;

export function isFeedTab(value: unknown): value is FeedTab {
  return typeof value === "string" && (FEED_TABS as readonly string[]).includes(value);
}

/**
 * The tab to open: the one the user last picked, otherwise Following once
 * they follow at least 5 people or have joined a community, otherwise
 * Discover.
 */
export function chooseFeedTab(
  saved: string | null | undefined,
  followingCount: number,
  communityCount: number,
): FeedTab {
  if (isFeedTab(saved)) return saved;
  return followingCount >= FOLLOWING_DEFAULT_MIN_FOLLOWS ||
    communityCount >= FOLLOWING_DEFAULT_MIN_COMMUNITIES
    ? "following"
    : "discover";
}

/** Page size from a query string value: 1 to 50, default 20. */
export function feedPageSize(raw: string | null | undefined): number {
  const n = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return FEED_PAGE_SIZE;
  return Math.min(n, FEED_MAX_PAGE_SIZE);
}

/**
 * Discover ranking, the same as public.discover_score() in the database:
 * (1 + 3·reactions + 5·comments) / (hours old + 2)^1.5. The 1 lets a new
 * post with no reactions yet rank by freshness.
 */
export function discoverScore(
  reactionCount: number,
  commentCount: number,
  publishedAt: string | Date,
  asOf: string | Date = new Date(),
): number {
  const hours = Math.max(
    0,
    (new Date(asOf).getTime() - new Date(publishedAt).getTime()) / 3_600_000,
  );
  return (1 + reactionCount * 3 + commentCount * 5) / Math.pow(hours + 2, 1.5);
}

// ---------------------------------------------------------------------------
// Cursors: base64url JSON. Clients pass them back untouched.
// ---------------------------------------------------------------------------

export type FollowingCursor = { t: "following"; publishedAt: string; id: string };
export type DiscoverCursor = { t: "discover"; asOf: string; score: number; id: string };
export type FeedCursor = FollowingCursor | DiscoverCursor;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toBase64Url(text: string): string {
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): string {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}

function isIsoTime(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

export function encodeCursor(cursor: FeedCursor): string {
  const body =
    cursor.t === "following"
      ? { t: "f", p: cursor.publishedAt, i: cursor.id }
      : { t: "d", a: cursor.asOf, s: cursor.score, i: cursor.id };
  return toBase64Url(JSON.stringify(body));
}

/** The cursor for this tab, or null if it's missing, malformed or another tab's. */
export function decodeCursor(raw: string | null | undefined, tab: FeedTab): FeedCursor | null {
  if (!raw || raw.length > 400) return null;
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(fromBase64Url(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    body = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof body.i !== "string" || !UUID_RE.test(body.i)) return null;
  if (tab === "following" && body.t === "f" && isIsoTime(body.p)) {
    return { t: "following", publishedAt: body.p, id: body.i };
  }
  if (
    tab === "discover" &&
    body.t === "d" &&
    isIsoTime(body.a) &&
    typeof body.s === "number" &&
    Number.isFinite(body.s)
  ) {
    return { t: "discover", asOf: body.a, score: body.s, id: body.i };
  }
  return null;
}

// ---------------------------------------------------------------------------
// What the feed routes return (docs/api.md)
// ---------------------------------------------------------------------------

export type FeedPost = {
  id: string;
  title: string | null;
  content: string;
  publishedAt: string;
  visibility: string;
  /** null only if the profile is gone. Anonymous posts: the placeholder. */
  author: {
    id: string;
    username: string;
    avatarUrl: string | null;
    /** Optional display name; always null on anonymous posts. */
    displayName?: string | null;
  } | null;
  isAnonymous: boolean;
  /** The viewer wrote it (anonymous posts included: only they see this). */
  isOwn: boolean;
  community: { id: string; name: string } | null;
  isNsfw: boolean;
  contentWarning: string | null;
  commentsOpen: boolean;
  reactionsOpen: boolean;
  /** Reactions in the post's current set (see src/lib/reactions.ts). */
  reactions: ReactionSummary;
  commentCount: number;
  viewerCommented: boolean;
  /** The viewer's muted tags on it (Following only): show it collapsed. */
  mutedTags: string[];
  /** vent, thread or story. */
  postType: string;
  /** A story chapter: its story and position. */
  story: { id: string; title: string; chapter: number | null } | null;
  /** A thread post: the thread's name. */
  threadTitle: string | null;
};

export type FeedPage = {
  tab: FeedTab;
  posts: FeedPost[];
  /** Pass back as ?cursor= for the next page; null at the end. */
  nextCursor: string | null;
};
