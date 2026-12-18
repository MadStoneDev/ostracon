/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped RPCs and embeds */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { loadReactionSummaries } from "@/lib/reaction-summaries";
import { emptyReactionSummary } from "@ostracon/shared/reactions";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { resolveTagFilters } from "@/utils/tag-filter";
import { loadCommentStats } from "@/lib/server/comment-stats";
import { loadPostExtras } from "@/lib/server/post-extras";
import { hotRanking } from "@/lib/server/hot";
import { mutedPostIds } from "@/lib/server/muted-words";
import {
  chooseFeedTab,
  decodeCursor,
  encodeCursor,
  FEED_PAGE_SIZE,
  type FeedPage,
  type FeedPost,
  type FeedReposter,
  type FeedTab,
} from "@ostracon/shared/feeds";

/**
 * The home feeds (packages/shared/src/feeds.ts, migrations 008 and 022).
 * Read as the user: the database functions run with their rights, so RLS
 * decides what they can see (visibility, NSFW opt-in, removed posts). Hot
 * starts from everyone's cached ranking (src/lib/server/hot.ts) and keeps
 * what this reader may see. Shared by the web app and the JSON API
 * (GET /api/feed/following, /hot, /discover). The reader's muted words
 * (migration 023) leave posts out of all three. Server only.
 */

type FeedRow = { id: string; published_at: string; score?: number; sort_at?: string; reposted_by?: string | null };

/** One page. A bad cursor starts from the top. */
export async function loadFeed(
  supabase: SupabaseClient,
  userId: string,
  tab: FeedTab,
  rawCursor: string | null,
  limit = FEED_PAGE_SIZE,
  options: { hideNsfw?: boolean } = {},
): Promise<FeedPage | { error: string }> {
  const cursor = decodeCursor(rawCursor, tab);
  // One extra row says whether there's another page.
  const take = limit + 1;

  let rows: FeedRow[];
  let asOf: string | null = null;
  // Following and Discover: rows were all scanned up to this one (muted
  // words can drop rows, so a page may end before the database's does).
  let lastScanned: FeedRow | null = null;
  let exhausted = true;
  if (tab === "hot") {
    const hot = await loadHotRows(supabase, cursor?.t === "hot" ? cursor : null, take);
    if ("error" in hot) return hot;
    rows = hot.rows;
    asOf = hot.asOf;
  } else {
    // Scores are worked out as of the first page, so pages don't shift.
    if (tab === "discover") asOf = cursor?.t === "discover" ? cursor.asOf : new Date().toISOString();
    let after: FeedRow | null = null;
    rows = [];
    // A few rounds at most: muted words drop posts, keep filling the page.
    for (let round = 0; round < MUTED_REFILL_ROUNDS; round++) {
      const batch = await loadChronoRows(supabase, tab, cursor, after, asOf, take);
      if ("error" in batch) return batch;
      const hidden = await mutedPostIds(supabase, batch.map((r) => r.id));
      rows.push(...batch.filter((r) => !hidden.has(r.id)));
      exhausted = batch.length < take;
      lastScanned = batch[batch.length - 1] ?? lastScanned;
      if (exhausted || rows.length >= take) break;
      after = lastScanned;
    }
  }

  const page = rows.slice(0, limit);
  // More: a full extra row, or rows left unscanned after a short page.
  const fullPage = rows.length > limit;
  const hasMore = fullPage || (tab !== "hot" && !exhausted);
  const last = fullPage ? page[page.length - 1] : tab === "hot" ? page[page.length - 1] : lastScanned;
  const nextCursor =
    hasMore && last
      ? tab === "following"
        ? encodeCursor({ t: "following", publishedAt: last.sort_at ?? last.published_at, id: last.id })
        : encodeCursor({ t: tab, asOf: asOf!, score: Number(last.score), id: last.id })
      : null;

  const reposters = new Map(page.filter((r) => r.reposted_by).map((r) => [r.id, r.reposted_by as string]));
  let posts = await hydrate(supabase, userId, page.map((r) => r.id), tab, reposters);
  // Marked Sensitive since the ranking was checked (F.36).
  if (tab === "hot") posts = posts.filter((p) => !p.isSensitive);
  // APP_NSFW=off for an app request: others' NSFW posts are left out (the
  // cursor still comes from the full page, so paging is unchanged). Row-level
  // security does the same for app sessions (migration 015).
  if (options.hideNsfw) posts = posts.filter((p) => !p.isNsfw || p.isOwn);
  return { tab, posts, nextCursor };
}

/** How many batches one page reads at most while muted words drop posts. */
const MUTED_REFILL_ROUNDS = 4;

/**
 * One batch of Following (newest first, with reposts) or Discover (by
 * score as of `asOf`), after the cursor or after `after`, the last row of
 * the previous batch in this page.
 */
async function loadChronoRows(
  supabase: SupabaseClient,
  tab: "following" | "discover",
  cursor: ReturnType<typeof decodeCursor>,
  after: FeedRow | null,
  asOf: string | null,
  take: number,
): Promise<FeedRow[] | { error: string }> {
  if (tab === "following") {
    const beforeAt = after ? (after.sort_at ?? after.published_at) : cursor?.t === "following" ? cursor.publishedAt : null;
    const beforeId = after ? after.id : cursor?.t === "following" ? cursor.id : null;
    const { data, error } = await supabase.rpc("feed_following_items", {
      p_before_at: beforeAt,
      p_before_id: beforeId,
      p_limit: take,
    });
    if (error) {
      console.error("[feeds] following:", error);
      return { error: "Couldn't load your feed" };
    }
    return (data ?? []) as FeedRow[];
  }
  const { data, error } = await supabase.rpc("feed_discover", {
    p_as_of: asOf,
    p_after_score: after ? Number(after.score) : cursor?.t === "discover" ? cursor.score : null,
    p_after_id: after ? after.id : cursor?.t === "discover" ? cursor.id : null,
    p_limit: take,
  });
  if (error) {
    console.error("[feeds] discover:", error);
    return { error: "Couldn't load Discover" };
  }
  return (data ?? []) as FeedRow[];
}

/**
 * Feed cards for these posts, in this order, as the viewer may see them
 * (the tag page, src/lib/server/tags.ts). Muted tags don't collapse here.
 */
export function loadPostsByIds(supabase: SupabaseClient, userId: string, ids: string[]): Promise<FeedPost[]> {
  return hydrate(supabase, userId, ids, "discover");
}

/** Post details, counts and the viewer's reactions/comments, in feed order. */
async function hydrate(
  supabase: SupabaseClient,
  userId: string,
  ids: string[],
  tab: FeedTab,
  reposters: Map<string, string> = new Map(),
): Promise<FeedPost[]> {
  if (ids.length === 0) return [];

  const reposterIds = [...new Set(reposters.values())];
  const [postsRes, reactionMap, mineRes, settingsRes, extras, reposterRes] = await Promise.all([
    supabase
      .from("fragments")
      .select(
        "id, user_id, title, content, published_at, visibility, is_anonymous, is_nsfw, is_sensitive, post_type, story_id, chapter_position, series_title, content_warning, comments_open, reactions_open, community_id, profiles:user_id (username, display_name, avatar_url), communities:community_id (name), stories:story_id (title)",
      )
      .in("id", ids),
    loadReactionSummaries(supabase, ids),
    // The viewer's own anonymous posts among these (only theirs are readable).
    supabase.from("fragment_authors").select("fragment_id").in("fragment_id", ids),
    tab === "following"
      ? supabase.from("profile_private").select("settings").eq("user_id", userId).maybeSingle()
      : Promise.resolve({ data: null }),
    loadPostExtras(supabase, ids),
    reposterIds.length > 0
      ? supabase.from("profiles").select("id, username, display_name").in("id", reposterIds)
      : Promise.resolve({ data: [] }),
  ]);
  const reposterById = new Map(
    ((reposterRes.data ?? []) as { id: string; username: string; display_name: string | null }[]).map((p) => [p.id, p]),
  );

  const mine = new Set(((mineRes.data ?? []) as any[]).map((r) => r.fragment_id as string));

  // Following: muted tags collapse the post (blocked tags never get here).
  const settings = ((settingsRes as any).data?.settings ?? {}) as {
    content_tag_mutelist?: unknown;
  };
  const mutelist =
    tab === "following" && Array.isArray(settings.content_tag_mutelist)
      ? settings.content_tag_mutelist.filter((t): t is string => typeof t === "string")
      : [];
  // Comment counts and muted tags side by side (F.20).
  const [{ counts: comments, commented }, mutedLabels] = await Promise.all([
    loadCommentStats(supabase, ids, userId, mine),
    mutelist.length > 0
      ? resolveTagFilters(supabase, ids, [], mutelist).then((r) => r.muteLabelsByPost)
      : Promise.resolve(new Map<string, string[]>()),
  ]);

  const byId = new Map(((postsRes.data ?? []) as any[]).map((p) => [p.id as string, p]));

  // Chapters: their stories' titles (the card's kicker), embedded above.
  const storyTitles = new Map<string, string>();
  for (const p of (postsRes.data ?? []) as any[]) {
    const story = Array.isArray(p.stories) ? p.stories[0] : p.stories;
    if (p.story_id && story?.title) storyTitles.set(p.story_id, story.title);
  }
  const out: FeedPost[] = [];
  for (const id of ids) {
    const p = byId.get(id);
    if (!p) continue;
    const profile = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
    const community = Array.isArray(p.communities) ? p.communities[0] : p.communities;
    const anonymous = isAnonymousAuthor(p.user_id);
    out.push({
      id: p.id,
      title: p.title || null,
      content: p.content ?? "",
      publishedAt: p.published_at,
      visibility: p.visibility ?? "public",
      author: profile
        ? {
            id: p.user_id,
            username: anonymous ? "Anonymous" : profile.username,
            avatarUrl: anonymous ? null : (profile.avatar_url ?? null),
            // Never for anonymous posts (migration 011).
            displayName: anonymous ? null : (profile.display_name ?? null),
          }
        : null,
      isAnonymous: anonymous,
      isOwn: p.user_id === userId || mine.has(p.id),
      community: p.community_id && community ? { id: p.community_id, name: community.name } : null,
      isNsfw: !!p.is_nsfw,
      contentWarning: p.content_warning ?? null,
      commentsOpen: p.comments_open !== false,
      reactionsOpen: p.reactions_open !== false,
      isSensitive: !!p.is_sensitive,
      reactions: reactionMap[p.id] ?? emptyReactionSummary(),
      commentCount: comments.get(p.id) ?? 0,
      viewerCommented: commented.has(p.id),
      mutedTags: mutedLabels.get(p.id) ?? [],
      postType: p.post_type ?? "vent",
      story:
        p.story_id && storyTitles.has(p.story_id)
          ? { id: p.story_id, title: storyTitles.get(p.story_id)!, chapter: p.chapter_position ?? null }
          : null,
      threadTitle: p.post_type === "thread" ? (p.series_title ?? null) : null,
      ...(extras.get(p.id) ?? {}),
      repostedBy: reposterFor(reposters.get(p.id), reposterById),
    });
  }
  return out;
}

function reposterFor(
  id: string | undefined,
  profiles: Map<string, { id: string; username: string; display_name: string | null }>,
): FeedReposter | null {
  const p = id ? profiles.get(id) : undefined;
  return p ? { id: p.id, username: p.username, displayName: p.display_name ?? null } : null;
}

/**
 * Hot: walk everyone's ranking from the cursor, keeping what this reader
 * may see (feed_hot_visible: blocks, mutes, filtered tags, NSFW opt-in) and
 * nothing that went under review since it was ranked, until a page is full.
 */
async function loadHotRows(
  supabase: SupabaseClient,
  cursor: { asOf: string; score: number; id: string } | null,
  take: number,
): Promise<{ rows: FeedRow[]; asOf: string } | { error: string }> {
  let ranking;
  try {
    ranking = await hotRanking(cursor?.asOf ?? null);
  } catch (error) {
    console.error("[feeds] hot ranking:", error);
    return { error: "Couldn't load Hot" };
  }
  // Past the cursor: lower score, or the same score and a lower id (the
  // database's order). On a newer ranking than the cursor's, this is close.
  let start = 0;
  if (cursor) {
    start = ranking.items.findIndex(
      ([id, score]) => score < cursor.score || (score === cursor.score && id < cursor.id),
    );
    if (start < 0) return { rows: [], asOf: ranking.asOf };
  }

  const admin = createAdminClient();
  const rows: FeedRow[] = [];
  const chunk = Math.max(take * 2, 20);
  for (let i = start; i < ranking.items.length && rows.length < take; i += chunk) {
    const slice = ranking.items.slice(i, i + chunk);
    const ids = slice.map(([id]) => id);
    const [visible, review, muted] = await Promise.all([
      supabase.rpc("feed_hot_visible", { p_ids: ids }),
      admin.rpc("fragments_under_review", { p_ids: ids }),
      mutedPostIds(supabase, ids),
    ]);
    if (visible.error) {
      console.error("[feeds] hot visible:", visible.error);
      return { error: "Couldn't load Hot" };
    }
    const shown = new Set(((visible.data ?? []) as unknown[]).map(rowId));
    const held = new Set(((review.data ?? []) as unknown[]).map(rowId));
    for (const [id, score] of slice) {
      if (shown.has(id) && !held.has(id) && !muted.has(id)) rows.push({ id, published_at: "", score });
      if (rows.length >= take) break;
    }
  }
  return { rows, asOf: ranking.asOf };
}

/** A SETOF uuid row: the bare value, or { <function name>: value }. */
function rowId(row: unknown): string {
  if (typeof row === "string") return row;
  const values = row && typeof row === "object" ? Object.values(row as Record<string, unknown>) : [];
  return typeof values[0] === "string" ? values[0] : "";
}

/** The tab to open for this user (packages/shared/src/feeds.ts chooseFeedTab). */
export async function feedTabFor(supabase: SupabaseClient, userId: string): Promise<FeedTab> {
  const { data: priv } = await supabase
    .from("profile_private")
    .select("feed_tab")
    .eq("user_id", userId)
    .maybeSingle();
  const saved = (priv as { feed_tab?: string | null } | null)?.feed_tab ?? null;
  if (saved === "following" || saved === "hot" || saved === "discover") return saved;
  const [{ count: follows }, { count: communities }] = await Promise.all([
    supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", userId),
    supabase.from("community_members").select("community_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  return chooseFeedTab(null, follows ?? 0, communities ?? 0);
}

/** Remember the tab the user picked. */
export async function saveFeedTab(
  userId: string,
  tab: FeedTab,
): Promise<boolean> {
  const { error } = await createAdminClient()
    .from("profile_private")
    .upsert({ user_id: userId, feed_tab: tab }, { onConflict: "user_id" });
  if (error) console.error("[feeds] save tab:", error);
  return !error;
}
