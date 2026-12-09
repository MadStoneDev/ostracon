"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";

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

export type SeriesSibling = {
  id: string;
  title: string | null;
  series_position: number | null;
};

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

  const nowIso = new Date().toISOString();
  const visible = siblings.filter(
    (s) => !s.published_at || s.published_at <= nowIso,
  );

  const sorted = [...visible].sort((a, b) => {
    const ap = a.series_position ?? Number.MAX_SAFE_INTEGER;
    const bp = b.series_position ?? Number.MAX_SAFE_INTEGER;
    if (ap !== bp) return ap - bp;
    return (a.created_at ?? "").localeCompare(b.created_at ?? "");
  });

  const idx = sorted.findIndex((s) => s.id === fragmentId);
  const prev = idx > 0 ? sorted[idx - 1] : null;
  const next = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;

  return {
    slug: current.series_slug,
    title: current.series_title,
    authorId: current.user_id,
    following: await getStoryFollowState(current.user_id, current.series_slug),
    total: sorted.length,
    position: current.series_position,
    prev: prev ? { id: prev.id, title: prev.title, series_position: prev.series_position } : null,
    next: next ? { id: next.id, title: next.title, series_position: next.series_position } : null,
  };
}

export async function getSeriesByUser(
  userId: string,
  slug: string,
): Promise<{
  title: string;
  posts: Array<{
    id: string;
    title: string | null;
    content: string;
    series_position: number | null;
    published_at: string | null;
    created_at: string | null;
    is_nsfw: boolean | null;
  }>;
} | null> {
  const supabase = await createClient();

  const { data } = await supabase
    .from("fragments")
    .select("id, title, content, series_position, series_title, published_at, created_at, is_nsfw")
    .eq("user_id", userId)
    .eq("series_slug", slug)
    .is("deleted_at", null)
    .eq("is_draft", false);

  if (!data || data.length === 0) return null;

  const nowIso = new Date().toISOString();
  const visible = data.filter((p) => !p.published_at || p.published_at <= nowIso);
  if (visible.length === 0) return null;

  const title = visible.find((p) => p.series_title)?.series_title ?? slug;

  const sorted = visible.sort((a, b) => {
    const ap = a.series_position ?? Number.MAX_SAFE_INTEGER;
    const bp = b.series_position ?? Number.MAX_SAFE_INTEGER;
    if (ap !== bp) return ap - bp;
    return (a.created_at ?? "").localeCompare(b.created_at ?? "");
  });

  return {
    title,
    posts: sorted.map((p) => ({
      id: p.id,
      title: p.title,
      content: p.content,
      series_position: p.series_position,
      published_at: p.published_at,
      created_at: p.created_at,
      is_nsfw: p.is_nsfw,
    })),
  };
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Does the signed-in user follow this quick thread (series_slug)? null if
 * they can't follow it: signed out, or it's their own. Stories have their
 * own follows (src/lib/server/stories.ts).
 */
export async function getStoryFollowState(
  authorId: string,
  slug: string,
): Promise<boolean | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id === authorId) return null;
  const { data } = await supabase
    .from("series_follows")
    .select("series_slug")
    .eq("user_id", user.id)
    .eq("author_id", authorId)
    .eq("series_slug", slug)
    .maybeSingle();
  return !!data;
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
  if (typeof authorId !== "string" || !UUID_RE.test(authorId)) {
    return { success: false, error: "Thread not found" };
  }
  if (typeof slug !== "string" || !SLUG_RE.test(slug) || slug.length > 200) {
    return { success: false, error: "Thread not found" };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };
  if (user.id === authorId) {
    return { success: false, error: "You can't follow your own thread" };
  }
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  if (follow) {
    // The thread must exist and be visible to the user (RLS on fragments).
    const { data: chapter } = await supabase
      .from("fragments")
      .select("id")
      .eq("user_id", authorId)
      .eq("series_slug", slug)
      .eq("is_draft", false)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    if (!chapter) return { success: false, error: "Thread not found" };

    const { error } = await supabase
      .from("series_follows")
      .insert({ user_id: user.id, author_id: authorId, series_slug: slug });
    if (error && error.code !== "23505") {
      console.error("Error following story:", error);
      return { success: false, error: "Failed to follow thread" };
    }
    return { success: true, following: true };
  }

  const { error } = await supabase
    .from("series_follows")
    .delete()
    .eq("user_id", user.id)
    .eq("author_id", authorId)
    .eq("series_slug", slug);
  if (error) {
    console.error("Error unfollowing story:", error);
    return { success: false, error: "Failed to unfollow thread" };
  }
  return { success: true, following: false };
}
