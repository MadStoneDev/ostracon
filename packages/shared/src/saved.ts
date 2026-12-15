/**
 * Saved posts (the web's /profile/saved, the app's Saved screen, and
 * GET /api/me/saved, F.27): the same list and words on both. A post is saved
 * from its "…" menu (Save / Saved, PUT/DELETE /api/posts/:id/save); story
 * chapters are posts, so they're saved the same way. Import-free for
 * `node --test`.
 */

import { personName } from "./display-name.ts";

export type SavedItem = {
  postId: string;
  /** When you saved it. */
  savedAt: string;
  title: string | null;
  /** Up to 180 characters of the post's plain text. */
  excerpt: string;
  /** Reading time, 0 for a post with no words. */
  minutesToRead: number;
  /** Null when the author's profile can't be read. */
  author: { username: string; displayName: string | null } | null;
  isNsfw: boolean;
  /** The post's content warning: the card shows it in place of the text. */
  contentWarning: string | null;
  /** A story chapter: its story's id (the card opens the reader). */
  storyId: string | null;
};

/**
 * One page of the list. `total` is how many saved posts you can still see,
 * across every page: show it, not the length of what's loaded.
 */
export type SavedPage = { items: SavedItem[]; nextCursor: string | null; total: number };

/** How much of the text the card shows. */
export const SAVED_EXCERPT_LENGTH = 180;

export const SAVED_COPY = {
  label: "Your library",
  title: "Saved posts",
  /** The way in: the link on your own profile (web) and the app's profile and drawer. */
  link: "Saved",
  back: "Back to profile",
  empty: "You haven't saved anything yet. Tap the bookmark icon on any post to keep it here.",
  /** A page whose saved posts were all deleted or are hidden from you, with more after it. */
  hiddenPage: "The posts saved here aren't available any more. Your older saved posts are on the next page.",
  /** Nothing left to show, but you have saved posts (on earlier pages). */
  end: "That's everything you've saved that's still available.",
  older: "Older saved posts",
  untitled: "Untitled",
  nsfw: "NSFW",
} as const;

/** "1 post bookmarked", "12 posts bookmarked". */
export function savedCountLabel(n: number): string {
  return `${n} ${n === 1 ? "post" : "posts"} bookmarked`;
}

/**
 * What to say when a page shows no cards. Deleted and hidden posts are left
 * out of each page, so an empty page doesn't always mean nothing is saved:
 * `total` is the count across every page, `hasMore` whether there's a next.
 */
export function savedEmptyText({ total, hasMore }: { total: number; hasMore: boolean }): string {
  if (total <= 0 && !hasMore) return SAVED_COPY.empty;
  return hasMore ? SAVED_COPY.hiddenPage : SAVED_COPY.end;
}

/**
 * The card's heading and preview. The title, else the start of the text;
 * a post behind a content warning shows the warning instead of its words.
 */
export function savedCardText(item: Pick<SavedItem, "title" | "excerpt" | "contentWarning">): {
  heading: string;
  preview: string;
  covered: boolean;
} {
  const title = item.title?.trim() || "";
  if (item.contentWarning) {
    return { heading: title || SAVED_COPY.untitled, preview: `Content warning: ${item.contentWarning}`, covered: true };
  }
  return { heading: title || item.excerpt.slice(0, 60) || SAVED_COPY.untitled, preview: item.excerpt, covered: false };
}

/** "Ada · 3 min · saved 4 Dec": author, reading time, when it was saved. */
export function savedMeta(
  item: Pick<SavedItem, "author" | "minutesToRead" | "savedAt">,
  formatDate: (d: Date) => string = (d) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
): string {
  const parts: string[] = [];
  if (item.author?.username) parts.push(personName(item.author.displayName, item.author.username));
  if (item.minutesToRead > 0) parts.push(`${item.minutesToRead} min`);
  const at = new Date(item.savedAt);
  if (!Number.isNaN(at.getTime())) parts.push(`saved ${formatDate(at)}`);
  return parts.join(" · ");
}
