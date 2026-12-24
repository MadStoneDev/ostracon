/**
 * Story stats (Ostracon+, G.1): for a story's author only. A number under 5
 * is never shown, nor sent: the database (story_stats(), migration 035) gives
 * null for it, 0 included, so nobody can be picked out. There are no stats
 * for posts that aren't in a story. A story's public page follows the same
 * rule for its reads and followers (publicCount, G.2).
 */

import { formatCount } from "./format-count.ts";

export const MIN_SHOWN_COUNT = 5;

export type StoryStats = {
  /** People who've read at least one chapter (you aren't counted). Null: fewer than 5. */
  readers: number | null;
  followers: number | null;
  /** People who've read every published chapter. Null: fewer than 5. */
  finished: number | null;
  /** finished as a percentage of readers; null when either is under 5. */
  completion: number | null;
  chapters: { id: string; title: string | null; number: number; readers: number | null }[];
};

export const FEWER_THAN_5 = `Fewer than ${MIN_SHOWN_COUNT}`;

/** "1,204", or "Fewer than 5". */
export function statLabel(n: number | null | undefined): string {
  return typeof n === "number" && n >= MIN_SHOWN_COUNT ? n.toLocaleString("en-AU") : FEWER_THAN_5;
}

/** A story's reads or followers as everyone sees them: "1.3k", or "Fewer than 5". */
export function publicCount(n: number | null | undefined): string {
  return typeof n === "number" && n >= MIN_SHOWN_COUNT ? formatCount(n) : FEWER_THAN_5;
}

/** A count as the API sends it: null under 5, so the number itself never leaves the server. */
export function countOrNull(n: number | null | undefined): number | null {
  return typeof n === "number" && n >= MIN_SHOWN_COUNT ? n : null;
}

/** "62%", or "Fewer than 5" while too few people have finished to say. */
export function completionLabel(stats: Pick<StoryStats, "completion">): string {
  return stats.completion === null ? FEWER_THAN_5 : `${stats.completion}%`;
}

/** A chapter's bar, as a share of the most-read chapter (0: too few to draw). */
export function chapterBar(stats: Pick<StoryStats, "chapters">, readers: number | null): number {
  const most = Math.max(0, ...stats.chapters.map((c) => c.readers ?? 0));
  return readers === null || most === 0 ? 0 : Math.round((readers / most) * 100);
}

export const STORY_STATS_COPY = {
  title: "Story stats",
  private: "Only you can see these.",
  small: `To protect readers, anything under ${MIN_SHOWN_COUNT} shows as “${FEWER_THAN_5}”.`,
  readers: "Readers",
  followers: "Following",
  completion: "Read every chapter",
  chapters: "Readers who reached each chapter",
  noStories: "Stats appear here once you publish a story.",
  noChapters: "This story has no published chapters yet.",
} as const;
