"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { getThread, setThreadFollow, threadFollowState } from "@/lib/server/series";
import { orderSeriesParts, seriesNeighbours, type SeriesNeighbour, type SeriesThread } from "@ostracon/shared/series";

export type SeriesSummary = {
  slug: string;
  title: string;
  count: number;
};

export async function listMySeries(): Promise<SeriesSummary[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("fragments")
    .select("series_slug, series_title")
    .eq("user_id", user.id)
    .not("series_slug", "is", null)
    .is("deleted_at", null);

  if (!data) return [];

  const map = new Map<string, SeriesSummary>();
  for (const row of data) {
    if (!row.series_slug || !row.series_title) continue;
    const existing = map.get(row.series_slug);
    if (existing) existing.count += 1;
    else map.set(row.series_slug, { slug: row.series_slug, title: row.series_title, count: 1 });
  }
  return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
}

export type SeriesSibling = SeriesNeighbour;

export type SeriesContext = {
  slug: string;
  title: string;
  authorId: string;
  /** Does the viewer follow this story? null: they can't (own story, signed out). */
  following: boolean | null;
  total: number;
  position: number | null;
  prev: SeriesSibling | null;
  next: SeriesSibling | null;
};

/** The thread around a post (the post page's "Part 2 · 5 posts" box). */
export async function getSeriesContext(fragmentId: string): Promise<SeriesContext | null> {
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("fragments")
    .select("user_id, series_slug, series_title, series_position")
    .eq("id", fragmentId)
    .single();
  if (!current?.series_slug || !current.series_title) return null;

  const { data: siblings } = await supabase
    .from("fragments")
    .select("id, title, series_position, published_at, created_at")
    .eq("user_id", current.user_id)
    .eq("series_slug", current.series_slug)
    .is("deleted_at", null)
    .eq("is_draft", false);
  if (!siblings) return null;

  const ordered = orderSeriesParts(siblings);
  const { prev, next } = seriesNeighbours(ordered, fragmentId);
  const { data: { user } } = await supabase.auth.getUser();

  return {
    slug: current.series_slug,
    title: current.series_title,
    authorId: current.user_id,
    following: await threadFollowState({ userId: user?.id ?? null, supabase }, current.user_id, current.series_slug),
    total: ordered.length,
    position: current.series_position,
    prev,
    next,
  };
}

/** One thread for /profile/:username/series/:slug (src/lib/server/series.ts). */
export async function getThreadByUser(authorId: string, slug: string): Promise<SeriesThread | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return getThread({ userId: user?.id ?? null, supabase }, authorId, slug);
}

/**
 * Follow or unfollow a quick thread. Followers get a push when the next post
 * goes live (src/lib/push/events.ts, pushNewChapter).
 */
export async function setStoryFollow(
  authorId: string,
  slug: string,
  follow: boolean,
): Promise<{ success: boolean; error?: string; following?: boolean }> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }
  const result = await setThreadFollow(ctx, authorId, slug, follow);
  return result.success ? { success: true, following: result.following } : { success: false, error: result.error };
}
