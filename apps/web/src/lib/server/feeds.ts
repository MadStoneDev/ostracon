/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped RPCs and embeds */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadReactionSummaries } from "@/lib/reaction-summaries";
import { emptyReactionSummary, reactionSetFor } from "@ostracon/shared/reactions";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { resolveTagFilters } from "@/utils/tag-filter";
import {
  chooseFeedTab,
  decodeCursor,
  encodeCursor,
  FEED_PAGE_SIZE,
  type FeedPage,
  type FeedPost,
  type FeedTab,
} from "@ostracon/shared/feeds";

/**
 * The home feeds (packages/shared/src/feeds.ts, migration 008). Read as the user: the
 * database functions run with their rights, so RLS decides what they can see
 * (visibility, NSFW opt-in, removed posts). Shared by the web app and the
 * JSON API (GET /api/feed/following, GET /api/feed/discover). Server only.
 */

type FeedRow = { id: string; published_at: string; score?: number };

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
  if (tab === "following") {
    const { data, error } = await supabase.rpc("feed_following", {
      p_before_published_at: cursor?.t === "following" ? cursor.publishedAt : null,
      p_before_id: cursor?.t === "following" ? cursor.id : null,
      p_limit: take,
    });
    if (error) {
      console.error("[feeds] following:", error);
      return { error: "Couldn't load your feed" };
    }
    rows = (data ?? []) as FeedRow[];
  } else {
    // Scores are worked out as of the first page, so pages don't shift.
    asOf = cursor?.t === "discover" ? cursor.asOf : new Date().toISOString();
    const { data, error } = await supabase.rpc("feed_discover", {
      p_as_of: asOf,
      p_after_score: cursor?.t === "discover" ? cursor.score : null,
      p_after_id: cursor?.t === "discover" ? cursor.id : null,
      p_limit: take,
    });
    if (error) {
      console.error("[feeds] discover:", error);
      return { error: "Couldn't load Discover" };
    }
    rows = (data ?? []) as FeedRow[];
  }

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor =
    hasMore && last
      ? tab === "following"
        ? encodeCursor({ t: "following", publishedAt: last.published_at, id: last.id })
        : encodeCursor({ t: "discover", asOf: asOf!, score: Number(last.score), id: last.id })
      : null;

  let posts = await hydrate(supabase, userId, page.map((r) => r.id), tab);
  // APP_NSFW=off for an app request: others' NSFW posts are left out (the
  // cursor still comes from the full page, so paging is unchanged). Row-level
  // security does the same for app sessions (migration 015).
  if (options.hideNsfw) posts = posts.filter((p) => !p.isNsfw || p.isOwn);
  return { tab, posts, nextCursor };
}

/** Post details, counts and the viewer's reactions/comments, in feed order. */
async function hydrate(
  supabase: SupabaseClient,
  userId: string,
  ids: string[],
  tab: FeedTab,
): Promise<FeedPost[]> {
  if (ids.length === 0) return [];

  const [postsRes, reactionMap, commentsRes, mineRes, settingsRes] = await Promise.all([
    supabase
      .from("fragments")
      .select(
        "id, user_id, title, content, published_at, visibility, is_anonymous, is_nsfw, post_type, story_id, chapter_position, series_title, content_warning, comments_open, reactions_open, community_id, profiles:user_id (username, display_name, avatar_url), communities:community_id (name)",
      )
      .in("id", ids),
    loadReactionSummaries(supabase, ids),
    supabase.from("fragment_comments").select("fragment_id, user_id").in("fragment_id", ids),
    // The viewer's own anonymous posts among these (only theirs are readable).
    supabase.from("fragment_authors").select("fragment_id").in("fragment_id", ids),
    tab === "following"
      ? supabase.from("profile_private").select("settings").eq("user_id", userId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const mine = new Set(((mineRes.data ?? []) as any[]).map((r) => r.fragment_id as string));
  const comments = new Map<string, number>();
  const commented = new Set<string>();
  for (const r of (commentsRes.data ?? []) as any[]) {
    comments.set(r.fragment_id, (comments.get(r.fragment_id) ?? 0) + 1);
    // On their own anonymous post the author comments as the placeholder.
    if (r.user_id === userId || (isAnonymousAuthor(r.user_id) && mine.has(r.fragment_id))) {
      commented.add(r.fragment_id);
    }
  }

  // Following: muted tags collapse the post (blocked tags never get here).
  let mutedLabels = new Map<string, string[]>();
  if (tab === "following") {
    const settings = ((settingsRes as any).data?.settings ?? {}) as {
      content_tag_mutelist?: unknown;
    };
    const mutelist = Array.isArray(settings.content_tag_mutelist)
      ? settings.content_tag_mutelist.filter((t): t is string => typeof t === "string")
      : [];
    if (mutelist.length > 0) {
      mutedLabels = (await resolveTagFilters(supabase, ids, [], mutelist)).muteLabelsByPost;
    }
  }

  const byId = new Map(((postsRes.data ?? []) as any[]).map((p) => [p.id as string, p]));

  // Chapters: their stories' titles (the card's kicker).
  const storyIds = [
    ...new Set(((postsRes.data ?? []) as any[]).map((p) => p.story_id).filter(Boolean) as string[]),
  ];
  const storyTitles = new Map<string, string>();
  if (storyIds.length > 0) {
    const { data: stories } = await supabase.from("stories").select("id, title").in("id", storyIds);
    for (const s of (stories ?? []) as any[]) storyTitles.set(s.id, s.title);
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
      reactions:
        reactionMap[p.id] ??
        emptyReactionSummary(reactionSetFor({ postType: p.post_type, isNsfw: p.is_nsfw })),
      commentCount: comments.get(p.id) ?? 0,
      viewerCommented: commented.has(p.id),
      mutedTags: mutedLabels.get(p.id) ?? [],
      postType: p.post_type ?? "vent",
      story:
        p.story_id && storyTitles.has(p.story_id)
          ? { id: p.story_id, title: storyTitles.get(p.story_id)!, chapter: p.chapter_position ?? null }
          : null,
      threadTitle: p.post_type === "thread" ? (p.series_title ?? null) : null,
    });
  }
  return out;
}

/** The tab to open for this user (packages/shared/src/feeds.ts chooseFeedTab). */
export async function feedTabFor(supabase: SupabaseClient, userId: string): Promise<FeedTab> {
  const { data: priv } = await supabase
    .from("profile_private")
    .select("feed_tab")
    .eq("user_id", userId)
    .maybeSingle();
  const saved = (priv as { feed_tab?: string | null } | null)?.feed_tab ?? null;
  if (saved === "following" || saved === "discover") return saved;
  const [{ count: follows }, { count: communities }] = await Promise.all([
    supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", userId),
    supabase.from("community_members").select("community_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  return chooseFeedTab(null, follows ?? 0, communities ?? 0);
}

/** Remember the tab the user picked. */
export async function saveFeedTab(
  supabase: SupabaseClient,
  userId: string,
  tab: FeedTab,
): Promise<boolean> {
  const { error } = await supabase
    .from("profile_private")
    .upsert({ user_id: userId, feed_tab: tab }, { onConflict: "user_id" });
  if (error) console.error("[feeds] save tab:", error);
  return !error;
}
