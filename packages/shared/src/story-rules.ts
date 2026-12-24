/**
 * Story rules shared by the story forms, the reader and the server
 * (apps/web/src/lib/server/stories.ts, migration 009). Import-free for `node --test`.
 */

import { ARCHIVED_LABEL } from "./post-rules.ts";
import { publicCount } from "./story-stats.ts";
import { normaliseAltText } from "./uploads.ts";

export const STORY_STATUSES = ["ongoing", "complete", "hiatus"] as const;
export type StoryStatus = (typeof STORY_STATUSES)[number];

export const STORY_STATUS_LABELS: Record<StoryStatus, string> = {
  ongoing: "Ongoing",
  complete: "Complete",
  hiatus: "On hiatus",
};

export const MAX_STORY_TITLE_LENGTH = 200;
export const MAX_STORY_BLURB_LENGTH = 300;
export const MAX_STORY_CONTENT_WARNING_LENGTH = 60;

/**
 * The Write screen's modes: Post and Story (F.39: there's no Thread mode;
 * a post joins a thread with "Add to a thread"). The values are database
 * values (fragments.post_type): a plain post is still "vent" there; only
 * the labels say Post (F.31). A post in a thread saves as "thread".
 */
export const WRITE_MODES = ["vent", "story"] as const;
export type WriteMode = (typeof WRITE_MODES)[number];
export type PostType = "vent" | "thread" | "story";

export const WRITE_MODE_LABELS: Record<WriteMode, string> = {
  vent: "Post",
  story: "Story",
};

/** The line under the switcher: what the picked mode is for. */
export const WRITE_MODE_HINTS: Record<WriteMode, string> = {
  vent: "Share an update or vent",
  story: "A chapter of one of your stories",
};

export function isWriteMode(value: unknown): value is WriteMode {
  return typeof value === "string" && (WRITE_MODES as readonly string[]).includes(value);
}

/** A story chapter, a quick-thread post, or a plain post (post_type "vent"). */
export function postTypeFor(opts: {
  storyId?: string | null;
  seriesTitle?: string | null;
}): PostType {
  if (opts.storyId) return "story";
  if (opts.seriesTitle && opts.seriesTitle.trim()) return "thread";
  return "vent";
}

export function isStoryStatus(value: unknown): value is StoryStatus {
  return typeof value === "string" && (STORY_STATUSES as readonly string[]).includes(value);
}

const chars = (s: string) => [...s].length;

export type StoryFields = {
  title: string;
  blurb: string | null;
  status: StoryStatus;
  isNsfw: boolean;
  contentWarning: string | null;
  communityId: string | null;
  coverUrl: string | null;
  /** The cover's description (alt text); null without a cover. */
  coverAlt: string | null;
};

export type StoryFieldsInput = {
  title?: unknown;
  blurb?: unknown;
  status?: unknown;
  isNsfw?: unknown;
  contentWarning?: unknown;
  communityId?: unknown;
  coverUrl?: unknown;
  coverAlt?: unknown;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A story's fields as stored: trimmed, empty optional text is null. Returns
 * the first problem as a message for the author.
 */
export function normaliseStoryFields(
  input: StoryFieldsInput,
): { ok: true; value: StoryFields } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Story details are required" };

  if (typeof input.title !== "string") return { ok: false, error: "Give your story a title" };
  const title = input.title.replace(/\s+/g, " ").trim();
  if (!title) return { ok: false, error: "Give your story a title" };
  if (chars(title) > MAX_STORY_TITLE_LENGTH) {
    return { ok: false, error: `Title must be ${MAX_STORY_TITLE_LENGTH} characters or less` };
  }

  let blurb: string | null = null;
  if (input.blurb !== undefined && input.blurb !== null) {
    if (typeof input.blurb !== "string") return { ok: false, error: "Blurb must be text" };
    blurb = input.blurb.replace(/\r\n/g, "\n").trim() || null;
    if (blurb && chars(blurb) > MAX_STORY_BLURB_LENGTH) {
      return { ok: false, error: `Blurb must be ${MAX_STORY_BLURB_LENGTH} characters or less` };
    }
  }

  const status = input.status === undefined || input.status === null ? "ongoing" : input.status;
  if (!isStoryStatus(status)) {
    return { ok: false, error: "Status must be ongoing, complete or hiatus" };
  }

  let contentWarning: string | null = null;
  if (input.contentWarning !== undefined && input.contentWarning !== null) {
    if (typeof input.contentWarning !== "string") {
      return { ok: false, error: "Content warning must be text" };
    }
    contentWarning = input.contentWarning.replace(/\s+/g, " ").trim() || null;
    if (contentWarning && chars(contentWarning) > MAX_STORY_CONTENT_WARNING_LENGTH) {
      return {
        ok: false,
        error: `Content warning must be ${MAX_STORY_CONTENT_WARNING_LENGTH} characters or less`,
      };
    }
  }

  let communityId: string | null = null;
  if (input.communityId !== undefined && input.communityId !== null && input.communityId !== "") {
    if (typeof input.communityId !== "string" || !UUID_RE.test(input.communityId)) {
      return { ok: false, error: "Community not found" };
    }
    communityId = input.communityId;
  }

  let coverUrl: string | null = null;
  if (input.coverUrl !== undefined && input.coverUrl !== null && input.coverUrl !== "") {
    if (typeof input.coverUrl !== "string" || input.coverUrl.length > 1000) {
      return { ok: false, error: "That cover image can't be used" };
    }
    coverUrl = input.coverUrl;
  }

  const alt = normaliseAltText(coverUrl ? input.coverAlt : null);
  if (!alt.ok) return { ok: false, error: alt.error };
  const coverAlt = alt.value;

  if (input.isNsfw !== undefined && typeof input.isNsfw !== "boolean") {
    return { ok: false, error: "NSFW must be true or false" };
  }

  return {
    ok: true,
    value: { title, blurb, status, isNsfw: !!input.isNsfw, contentWarning, communityId, coverUrl, coverAlt },
  };
}

export type ChapterLike = {
  id: string;
  chapter_position: number | null;
  is_draft?: boolean | null;
  published_at?: string | null;
  deleted_at?: string | null;
};

/** Live for readers: published and not removed (a scheduled chapter is a draft until it's released). */
export function isChapterLive(c: ChapterLike): boolean {
  return !c.is_draft && !c.deleted_at;
}

/** Chapters in reading order (position, then id for a stable tie-break). */
export function sortChapters<T extends ChapterLike>(chapters: T[]): T[] {
  return [...chapters].sort((a, b) => {
    const ap = a.chapter_position ?? Number.MAX_SAFE_INTEGER;
    const bp = b.chapter_position ?? Number.MAX_SAFE_INTEGER;
    return ap !== bp ? ap - bp : a.id.localeCompare(b.id);
  });
}

/**
 * The chapters a reader sees, in order, numbered 1, 2, 3... (drafts and
 * scheduled chapters don't take a number).
 */
export function readerChapters<T extends ChapterLike>(
  chapters: T[],
): (T & { number: number })[] {
  return sortChapters(chapters)
    .filter(isChapterLive)
    .map((c, i) => ({ ...c, number: i + 1 }));
}

/**
 * Find a chapter from the URL segment: its id, or its number among the
 * reader's chapters ("/story/<id>/3").
 */
export function findChapter<T extends { id: string; number: number }>(
  chapters: T[],
  segment: string,
): T | null {
  if (/^\d{1,6}$/.test(segment)) {
    const n = Number(segment);
    return chapters.find((c) => c.number === n) ?? null;
  }
  return chapters.find((c) => c.id === segment) ?? null;
}

/** Reading position as stored: a number from 0 to 1. */
export function clampPosition(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, Math.round(n * 1000) / 1000));
}

/** Read to here (or further) and the chapter counts as read. */
export const READ_THRESHOLD = 0.9;

/**
 * Where "Continue reading" goes: the chapter they were in (unless they
 * finished it, then the next one), else the first unread chapter, else the
 * first. null when there's nothing to read.
 */
export function resumeTarget<T extends { id: string }>(
  chapters: T[],
  progress: { fragment_id: string | null; position: number } | null,
  readIds: Set<string>,
): { chapter: T; position: number; started: boolean } | null {
  if (chapters.length === 0) return null;
  if (progress?.fragment_id) {
    const i = chapters.findIndex((c) => c.id === progress.fragment_id);
    if (i >= 0) {
      if (progress.position < READ_THRESHOLD) {
        return { chapter: chapters[i], position: progress.position, started: true };
      }
      if (i + 1 < chapters.length) {
        return { chapter: chapters[i + 1], position: 0, started: true };
      }
    }
  }
  const unread = chapters.find((c) => !readIds.has(c.id));
  const started = readIds.size > 0 || !!progress;
  return { chapter: unread ?? chapters[0], position: 0, started };
}

/** The order after moving one chapter (drag and drop, or up/down). */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length) return items;
  const target = Math.max(0, Math.min(items.length - 1, to));
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next;
}

/** Reading speed for "N min read" on the contents page. */
export const WORDS_PER_MINUTE = 230;

/**
 * Words in post HTML, stored as fragments.word_count when a post or chapter
 * is saved (migration 011's html_word_count counts the same way).
 */
export function wordCount(html: string | null | undefined): number {
  const text = String(html ?? "")
    .replace(/<[^>]*>|&[a-zA-Z#0-9]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.split(" ").length : 0;
}

/** Minutes to read, at least 1 for any words; null when unknown or empty. */
export function minutesToRead(words: number | null | undefined): number | null {
  if (typeof words !== "number" || !Number.isFinite(words) || words <= 0) return null;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** "4 min read", or null. */
export function readTimeLabel(words: number | null | undefined): string | null {
  const m = minutesToRead(words);
  return m === null ? null : `${m} min read`;
}

// Contents page and reader wording (StoryContents.dc.html, Reader.dc.html),
// the same on the web and in the app.

/** "Continue · Chapter 4", or "Start reading" before the first one. */
export function resumeLabel(resume: { number: number; started: boolean } | null): string | null {
  if (!resume) return null;
  return resume.started ? `Continue · Chapter ${resume.number}` : "Start reading";
}

/** A chapter's title, or "Chapter 4" (or "Untitled chapter" when it has no number). */
export function chapterTitle(title: string | null | undefined, number: number | null | undefined): string {
  const name = title?.trim();
  if (name) return name;
  return typeof number === "number" ? `Chapter ${number}` : "Untitled chapter";
}

/**
 * "9 chapters · 1.3k reads · 214 followers". Reads and followers under 5
 * show as "Fewer than 5", for everyone and as in Story stats (G.2); the
 * API sends those as null.
 */
export function storyStatsLabel(chapters: number, reads: number | null, followers: number | null): string {
  return [
    `${chapters} ${chapters === 1 ? "chapter" : "chapters"}`,
    `${publicCount(reads)} reads`,
    `${publicCount(followers)} followers`,
  ].join(" · ");
}

/** The reader's comments link: "Comments off", "Comment" or "9 comments". */
export function chapterCommentsLabel(open: boolean, count: number): string {
  if (!open) return "Comments off";
  if (!count) return "Comment";
  return `${count} ${count === 1 ? "comment" : "comments"}`;
}

/** The reader's last button, after the latest chapter. */
export function chapterEndLabel(status: string | null | undefined): string {
  return status === "complete" ? "The end · Back to contents" : "You're up to date · Contents";
}

/** "12 Dec 2026", for chapter rows. */
export function chapterDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * A chapter row's second line on the contents page: "12 Dec 2026 · 9 min
 * read" when it's live; for the author, "Draft · only you can see it",
 * "Scheduled · 20 Dec 2026", "Removed" or "Archived · community deleted".
 * A scheduled chapter isn't
 * `isDraft`, and its `publishedAt` is when it's due (GET /api/stories/:id).
 */
export function chapterRowMeta(c: {
  live: boolean;
  isRemoved: boolean;
  isDraft: boolean;
  /** Its community was deleted (G.2): only the author sees it. */
  isArchived?: boolean;
  publishedAt: string | null;
  readTime: string | null;
}): string {
  if (c.isArchived && !c.isRemoved) return ARCHIVED_LABEL;
  if (c.live) return [chapterDate(c.publishedAt), c.readTime].filter(Boolean).join(" · ");
  if (c.isRemoved) return "Removed";
  if (c.isDraft) return "Draft · only you can see it";
  return `Scheduled · ${chapterDate(c.publishedAt)}`;
}

/**
 * The story form and chapter list (the web's /story/new and
 * /story/:id/edit, the app's New story and Edit story screens, F.27).
 */
export const STORY_FORM_COPY = {
  newTitle: "New story",
  editTitle: "Edit story",
  intro: "A story has chapters you post over time. Readers can follow it and pick up where they left off.",
  cover: "Cover",
  coverHint: "Optional. Without one, readers see the title set on a plain cover.",
  title: "Title",
  titlePlaceholder: "The Lighthouse Keeper",
  blurb: "Blurb",
  blurbPlaceholder: "What's it about? A line or two for the contents page.",
  status: "Status",
  contentWarning: "Content warning (every chapter)",
  contentWarningPlaceholder: "Optional, e.g. grief, violence",
  nsfw: "NSFW",
  nsfwHint: "Every chapter is hidden unless readers choose to see NSFW posts.",
  community: "Community",
  noCommunity: "None (your profile only)",
  communityHint: "New chapters are posted there too.",
  named: "Stories are always posted under your name. To share something anonymously, use Post.",
  create: "Create and write chapter 1",
  save: "Save story",
  saved: "Saved.",
  chapters: "Chapters",
  addChapter: "Add chapter",
  noChapters: "No chapters yet.",
  reorderHint: "Use the arrows to change the order.",
  savingOrder: "Saving order…",
  orderFailed: "Couldn't save the new order",
  deleteStory: "Delete story",
  editStory: "Edit story",
} as const;

/** The author's chapter list: "Draft", "Scheduled for 20 Dec, 9:00 am", "Removed by moderators", "Published". */
export function managedChapterState(
  c: { isDraft: boolean; scheduledFor?: string | null; isRemoved: boolean; isArchived?: boolean },
): string {
  if (c.isRemoved) return "Removed by moderators";
  if (c.isArchived) return ARCHIVED_LABEL;
  if (c.scheduledFor) {
    return `Scheduled for ${new Date(c.scheduledFor).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    })}`;
  }
  return c.isDraft ? "Draft" : "Published";
}

/** Deleting a story: it takes every chapter (and their comments) with it. */
export function deleteStoryConfirm(title: string, chapters: number): { title: string; body: string; confirm: string } {
  return {
    title: "Delete this story?",
    body: `"${title}" and all ${chapters} of its ${chapters === 1 ? "chapter" : "chapters"} (with their comments) will be deleted. This can't be undone.`,
    confirm: "Delete story",
  };
}

/** Deleting one chapter from the chapter list. */
export const DELETE_CHAPTER_CONFIRM = {
  title: "Delete this chapter?",
  body: "It's deleted with its comments and reactions. This can't be undone.",
  confirm: "Delete chapter",
  done: "Chapter deleted",
} as const;
