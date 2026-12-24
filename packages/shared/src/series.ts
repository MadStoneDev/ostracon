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
 * A thread's parts in order: by position, then oldest first. (The rows are
 * published ones; drafts and scheduled posts are never read here.)
 */
export function orderSeriesParts<T extends SeriesPartRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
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
  /** The number the next part takes ("Add part N", F.39). */
  nextPart: number;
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

// ---------------------------------------------------------------------------
// Picking a thread in Write (F.39). There's no Thread mode any more: a post
// joins a thread only when the writer picks one ("Add to a thread"), by its
// slug. A new thread gets a slug of its own, so it never joins an old thread
// whose name happens to match.
// ---------------------------------------------------------------------------

/** One of your threads in Write's picker (GET /api/me/threads). */
export type ThreadSummary = {
  slug: string;
  title: string;
  /** Published parts. */
  parts: number;
  /** When the latest part went up (or, with none up yet, was written). */
  lastAt: string | null;
  /** The part number a new post takes. */
  nextPart: number;
};

/** A row of your own posts, as the picker reads them (fragments, not deleted). */
export type ThreadRow = {
  series_slug: string | null;
  series_title: string | null;
  series_position: number | null;
  is_draft: boolean | null;
  scheduled_for?: string | null;
  published_at: string | null;
  created_at: string | null;
};

/**
 * The next part number: one after the highest part so far, and never less
 * than one after the number of parts.
 */
export function nextSeriesPart(positions: readonly (number | null | undefined)[], count = positions.length): number {
  let max = 0;
  for (const p of positions) if (typeof p === "number" && Number.isFinite(p) && p > max) max = Math.floor(p);
  return Math.max(max, count) + 1;
}

/**
 * Your threads, newest first (by their latest part). Parts counts what's up;
 * the next part also steps past scheduled parts. A thread that only has a
 * draft so far is listed with no parts.
 */
export function summariseThreads(rows: readonly ThreadRow[]): ThreadSummary[] {
  type Acc = { slug: string; title: string; titleAt: string; parts: number; positions: (number | null)[]; lastAt: string | null; lastDraftAt: string | null };
  const map = new Map<string, Acc>();
  for (const r of rows) {
    if (!r.series_slug || !isSeriesSlug(r.series_slug)) continue;
    const at = r.published_at ?? r.created_at ?? "";
    let t = map.get(r.series_slug);
    if (!t) {
      t = { slug: r.series_slug, title: r.series_title || r.series_slug, titleAt: at, parts: 0, positions: [], lastAt: null, lastDraftAt: null };
      map.set(r.series_slug, t);
    } else if (r.series_title && at > t.titleAt) {
      // The newest part's name.
      t.title = r.series_title;
      t.titleAt = at;
    }
    const live = r.is_draft === false;
    const scheduled = !live && !!r.scheduled_for;
    if (live) {
      t.parts += 1;
      if (at && (!t.lastAt || at > t.lastAt)) t.lastAt = at;
    } else if (r.created_at && (!t.lastDraftAt || r.created_at > t.lastDraftAt)) {
      t.lastDraftAt = r.created_at;
    }
    if (live || scheduled) t.positions.push(r.series_position);
  }
  return [...map.values()]
    .map((t) => ({
      slug: t.slug,
      title: t.title,
      parts: t.parts,
      lastAt: t.lastAt ?? t.lastDraftAt,
      nextPart: nextSeriesPart(t.positions, t.positions.length),
    }))
    .sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || a.title.localeCompare(b.title));
}

/**
 * A slug for a new thread that none of yours has: the name's own slug, or
 * with -2, -3… after it.
 */
export function uniqueSeriesSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = base.slice(0, 190).replace(/-+$/, "") || "thread";
  if (!used.has(root)) return root;
  for (let n = 2; ; n++) {
    const candidate = `${root}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

function shortTime(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const seconds = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = `${at.getDate()} ${months[at.getMonth()]}`;
  return at.getFullYear() === now.getFullYear() ? day : `${day} ${at.getFullYear()}`;
}

/** A thread's line in the picker: "3 parts · last 2d ago · Part 4 next". */
export function threadPickerLine(t: Pick<ThreadSummary, "parts" | "lastAt" | "nextPart">, now: Date = new Date()): string {
  const when = t.lastAt ? shortTime(t.lastAt, now) : "";
  return [seriesPartsLabel(t.parts), when ? `last ${when}` : null, `Part ${t.nextPart} next`].filter(Boolean).join(" · ");
}

/** The chip once a thread is picked: "Night shifts · Part 4". */
export function threadChipLabel(title: string, part: number | null): string {
  return part ? `${title} · Part ${part}` : title;
}

/** The writer's own latest part of a thread: "Add part 5". */
export function addPartLabel(next: number): string {
  return `Add part ${next}`;
}

/**
 * Whether to show "Add part N" on this post: the viewer wrote the thread and
 * it's the thread's latest part (the last in order).
 */
export function showsAddPart(opts: { viewerId: string | null | undefined; authorId: string; postId: string; orderedIds: readonly string[] }): boolean {
  return !!opts.viewerId && opts.viewerId === opts.authorId && opts.orderedIds.length > 0 && opts.orderedIds[opts.orderedIds.length - 1] === opts.postId;
}

export const THREAD_PICKER_TEXT = {
  add: "Add to a thread",
  sheetTitle: "Add to a thread",
  startNew: "Start a new thread",
  startNewHint: "Just give it a name",
  nameLabel: "Thread name",
  namePlaceholder: "e.g. Night shifts",
  create: "Start thread",
  yours: "Your threads",
  none: "Not in a thread",
  noneHint: "Post it on its own",
  empty: "You haven't started a thread yet.",
  moreOptions: "More options",
  postTitle: "Title (optional)",
  part: "Part number",
  remove: "Not in a thread",
} as const;
