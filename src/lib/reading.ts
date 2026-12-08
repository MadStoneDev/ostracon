/**
 * The chapter reader's rules: how far down you are, when to save it
 * (api.md: on open, every few seconds while scrolling, on background; 60 a
 * minute at most), and the chapters either side. Pure.
 */

export const PROGRESS_INTERVAL_MS = 4000;
export const READ_AT = 0.9;

/** 0 (top) to 1 (end) from a scroll event. Short chapters that fit are read at 1. */
export function scrollPosition(offsetY: number, contentHeight: number, viewportHeight: number): number {
  const scrollable = contentHeight - viewportHeight;
  if (!(scrollable > 0)) return contentHeight > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, offsetY / scrollable));
}

/** The scroll offset that puts the reader back at `position`. */
export function offsetFor(position: number, contentHeight: number, viewportHeight: number): number {
  const scrollable = Math.max(0, contentHeight - viewportHeight);
  return Math.round(Math.max(0, Math.min(1, position)) * scrollable);
}

export type ProgressSaver = { lastSentAt: number; lastSent: number | null };

/**
 * Send now? Not more than every PROGRESS_INTERVAL_MS, and only when the
 * place moved by 1% or more, or crossed into "read". `force` (opening,
 * backgrounding, leaving) skips the interval but not the "nothing changed".
 */
export function shouldSendProgress(state: ProgressSaver, position: number, now: number, force = false): boolean {
  const moved = state.lastSent === null || Math.abs(position - state.lastSent) >= 0.01;
  const crossedRead = state.lastSent !== null && state.lastSent < READ_AT && position >= READ_AT;
  if (!moved && !crossedRead) return false;
  if (force || crossedRead || state.lastSent === null) return true;
  return now - state.lastSentAt >= PROGRESS_INTERVAL_MS;
}

export type ChapterLike = { id: string; number: number | null; isDraft: boolean; isRemoved: boolean; title: string | null };

/** Live chapters a reader can open, in order (number set). */
export function readableChapters<T extends ChapterLike>(chapters: readonly T[]): T[] {
  return chapters.filter((c) => c.number !== null && !c.isDraft && !c.isRemoved);
}

export function neighbours<T extends ChapterLike>(chapters: readonly T[], id: string): { prev: T | null; next: T | null; index: number; total: number } {
  const list = readableChapters(chapters);
  const index = list.findIndex((c) => c.id === id);
  return {
    prev: index > 0 ? list[index - 1] : null,
    next: index >= 0 && index < list.length - 1 ? list[index + 1] : null,
    index,
    total: list.length,
  };
}

/** "Chapter 2 · The keeper" (or just "Chapter 2"); drafts and scheduled for the author. */
export function chapterLabel(c: ChapterLike & { publishedAt?: string | null }, now: Date = new Date()): string {
  const name = c.title?.trim();
  if (c.number === null) {
    const state = c.isRemoved ? "Removed" : c.isDraft ? "Draft" : c.publishedAt && new Date(c.publishedAt) > now ? "Scheduled" : "Not live";
    return name ? `${state} · ${name}` : state;
  }
  return name ? `Chapter ${c.number} · ${name}` : `Chapter ${c.number}`;
}

export function minutesLabel(minutes: number | null): string | null {
  if (minutes === null || minutes === undefined) return null;
  return `${Math.max(1, Math.round(minutes))} min read`;
}

/** "Start reading" / "Continue reading · Chapter 2". */
export function resumeLabel(resume: { number: number; started: boolean } | null): string | null {
  if (!resume) return null;
  return resume.started ? `Continue reading · Chapter ${resume.number}` : "Start reading";
}
