/**
 * Quick threads (a profile's series: fragments.series_slug), as the
 * website's /profile/:username/series/:slug and the app's thread screen
 * show them (F.28): parts in order, previous and next, follow. Pure.
 */
import { readingTimeMinutes } from "./reading.ts";

export const SERIES_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export function isSeriesSlug(value: unknown): value is string {
  return typeof value === "string" && value.length <= 200 && SERIES_SLUG_PATTERN.test(value);
}

export type SeriesPartRow = {
  id: string;
  title: string | null;
  series_position: number | null;
  published_at: string | null;
  created_at: string | null;
};

/**
 * The parts readers can see (published, not scheduled for later), in the
 * thread's order: by position, then oldest first.
 */
export function orderSeriesParts<T extends SeriesPartRow>(rows: readonly T[], now: Date = new Date()): T[] {
  const nowIso = now.toISOString();
  return rows
    .filter((p) => !p.published_at || p.published_at <= nowIso)
    .sort((a, b) => {
      const ap = a.series_position ?? Number.MAX_SAFE_INTEGER;
      const bp = b.series_position ?? Number.MAX_SAFE_INTEGER;
      if (ap !== bp) return ap - bp;
      return (a.created_at ?? "").localeCompare(b.created_at ?? "");
    });
}

export type SeriesNeighbour = { id: string; title: string | null; series_position: number | null };

/** The parts before and after `id` in an ordered thread. */
export function seriesNeighbours(
  ordered: readonly SeriesPartRow[],
  id: string,
): { index: number; prev: SeriesNeighbour | null; next: SeriesNeighbour | null } {
  const index = ordered.findIndex((p) => p.id === id);
  const pick = (p: SeriesPartRow | undefined): SeriesNeighbour | null =>
    p ? { id: p.id, title: p.title, series_position: p.series_position } : null;
  return {
    index,
    prev: index > 0 ? pick(ordered[index - 1]) : null,
    next: index >= 0 ? pick(ordered[index + 1]) : null,
  };
}

/** A neighbour's link text: its title, or "Part 3". */
export function seriesPartLabel(p: SeriesNeighbour): string {
  return p.title || `Part ${p.series_position ?? "—"}`;
}

export function seriesPartsLabel(n: number): string {
  return `${n} ${n === 1 ? "part" : "parts"}`;
}

/** "Part 2 · 5 posts" (or "Part of · 5 posts") above the thread's title on a post. */
export function seriesNavHeading(position: number | null, total: number): string {
  return `${position ? `Part ${position}` : "Part of"} · ${total} ${total === 1 ? "post" : "posts"}`;
}

export function seriesTotalMinutes(parts: readonly { content: string }[]): number {
  return parts.reduce((sum, p) => sum + readingTimeMinutes(p.content), 0);
}

/** One thread (GET /api/users/:id/series/:slug). */
export type SeriesThread = {
  authorId: string;
  slug: string;
  title: string;
  /** null: you can't follow it (your own). */
  following: boolean | null;
  parts: {
    id: string;
    title: string | null;
    preview: string;
    minutes: number;
    position: number;
    publishedAt: string | null;
    isNsfw: boolean;
  }[];
  totalMinutes: number;
};

export const SERIES_TEXT = {
  kicker: "Thread",
  follow: "Follow thread",
  following: "Following thread",
  view: "View thread",
  previous: "Previous",
  next: "Next",
  missing: "This thread isn't available",
} as const;
