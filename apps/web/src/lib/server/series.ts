import { createAdminClient } from "@/utils/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { readingTimeMinutes, stripHtml } from "@ostracon/shared/reading";
import {
  isSeriesSlug,
  nextSeriesPart,
  orderSeriesParts,
  summariseThreads,
  type SeriesThread,
  type ThreadRow,
  type ThreadSummary,
} from "@ostracon/shared/series";

/**
 * Quick threads (a profile's series, F.28): one thread's parts and whether
 * you follow it, following it, and your own threads for Write's picker
 * (F.39). The website's
 * /profile/:username/series/:slug and post pages (src/actions/series-actions.ts)
 * and the app (GET /api/users/:id/series/:slug, PUT/DELETE …/follow) run
 * this. Reads go through the caller's client, so a post's own row-level
 * security decides what they see. Server only.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SeriesCaller = { userId: string | null; supabase: SupabaseClient };

/** Does the caller follow this thread? null when they can't (signed out, their own). */
export async function threadFollowState(ctx: SeriesCaller, authorId: string, slug: string): Promise<boolean | null> {
  if (!ctx.userId || ctx.userId === authorId) return null;
  const { data } = await ctx.supabase
    .from("series_follows")
    .select("series_slug")
    .eq("user_id", ctx.userId)
    .eq("author_id", authorId)
    .eq("series_slug", slug)
    .maybeSingle();
  return !!data;
}

/** The thread with its parts in order, or null if there's nothing the caller can see. */
export async function getThread(ctx: SeriesCaller, authorId: unknown, slug: unknown): Promise<SeriesThread | null> {
  if (typeof authorId !== "string" || !UUID_RE.test(authorId) || !isSeriesSlug(slug)) return null;
  const { data } = await ctx.supabase
    .from("fragments")
    .select("id, title, content, series_position, series_title, published_at, created_at, is_nsfw")
    .eq("user_id", authorId)
    .eq("series_slug", slug)
    .is("deleted_at", null)
    .eq("is_draft", false);
  type Row = {
    id: string;
    title: string | null;
    content: string | null;
    series_position: number | null;
    series_title: string | null;
    published_at: string | null;
    created_at: string | null;
    is_nsfw: boolean | null;
  };
  const parts = orderSeriesParts((data ?? []) as Row[]);
  if (parts.length === 0) return null;
  const title = parts.find((p) => p.series_title)?.series_title ?? slug;
  const mapped = parts.map((p, i) => ({
    id: p.id,
    title: p.title,
    preview: stripHtml(p.content ?? "").slice(0, 180),
    minutes: readingTimeMinutes(p.content ?? ""),
    position: p.series_position ?? i + 1,
    publishedAt: p.published_at,
    isNsfw: !!p.is_nsfw,
  }));
  return {
    authorId,
    slug,
    title,
    following: await threadFollowState(ctx, authorId, slug),
    parts: mapped,
    totalMinutes: mapped.reduce((sum, p) => sum + p.minutes, 0),
    nextPart:
      ctx.userId === authorId
        ? ((await ownNextPart({ userId: ctx.userId, supabase: ctx.supabase }, slug)) ?? nextSeriesPart(parts.map((p) => p.series_position)))
        : nextSeriesPart(parts.map((p) => p.series_position)),
  };
}

/**
 * The next part number of one of your threads, counting parts that are
 * scheduled (as Write's picker does). null if it has none.
 */
export async function ownNextPart(ctx: { userId: string; supabase: SupabaseClient }, slug: string): Promise<number | null> {
  const { data } = await ctx.supabase
    .from("fragments")
    .select("series_slug, series_title, series_position, is_draft, scheduled_for, published_at, created_at")
    .eq("user_id", ctx.userId)
    .eq("series_slug", slug)
    .is("deleted_at", null)
    .limit(2000);
  return summariseThreads((data ?? []) as ThreadRow[])[0]?.nextPart ?? null;
}

/**
 * Your threads for Write's "Add to a thread" (GET /api/me/threads and the
 * web's picker), newest first: each with its parts, when the last went up
 * and the next part number. Read as you (your own rows, any state).
 */
export async function listMyThreads(ctx: { userId: string; supabase: SupabaseClient }): Promise<ThreadSummary[]> {
  const { data, error } = await ctx.supabase
    .from("fragments")
    .select("series_slug, series_title, series_position, is_draft, scheduled_for, published_at, created_at")
    .eq("user_id", ctx.userId)
    .not("series_slug", "is", null)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(`threads: ${error.message}`);
  return summariseThreads((data ?? []) as ThreadRow[]);
}

/**
 * Follow or unfollow a thread. Followers get a push when the next part goes
 * live (src/lib/push/events.ts, pushNewChapter).
 */
export async function setThreadFollow(
  ctx: { userId: string; supabase: SupabaseClient },
  authorId: unknown,
  slug: unknown,
  follow: boolean,
): Promise<{ success: true; following: boolean } | WriteFailure> {
  if (typeof authorId !== "string" || !UUID_RE.test(authorId) || !isSeriesSlug(slug)) {
    return failure("Thread not found", 404);
  }
  if (ctx.userId === authorId) return failure("You can't follow your own thread", 400);
  if (follow) {
    // The thread must exist and be visible to the caller (RLS on fragments).
    const { data: part } = await ctx.supabase
      .from("fragments")
      .select("id")
      .eq("user_id", authorId)
      .eq("series_slug", slug)
      .eq("is_draft", false)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    if (!part) return failure("Thread not found", 404);
    const { error } = await createAdminClient()
      .from("series_follows")
      .insert({ user_id: ctx.userId, author_id: authorId, series_slug: slug });
    if (error && error.code !== "23505") {
      console.error("[series] follow failed:", error);
      return failure("Failed to follow thread", 500);
    }
    return { success: true, following: true };
  }
  const { error } = await createAdminClient()
    .from("series_follows")
    .delete()
    .eq("user_id", ctx.userId)
    .eq("author_id", authorId)
    .eq("series_slug", slug);
  if (error) {
    console.error("[series] unfollow failed:", error);
    return failure("Failed to unfollow thread", 500);
  }
  return { success: true, following: false };
}
