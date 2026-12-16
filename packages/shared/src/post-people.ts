/**
 * Who commented on a post or reacted to it (F.18; grouped by reaction since
 * F.32): the people sheet behind a long press on a reaction (web:
 * right-click or long press), and its route GET /api/posts/:id/people
 * (docs/api.md). Tabs: Comments first, then one per reaction the post has,
 * most used first, then Reposts, with counts. The database
 * (fragment_people(), fragment_people_counts(), migration 029) leaves out
 * the anonymous placeholder and anyone the viewer blocked or muted, in the
 * lists and the counts alike. Import-free for `node --test`.
 */
import { REACTION_KEYS, isReactionKey, reactionByKey } from "./reactions.ts";

export const COMMENTS_TAB = "comments";
/** Who reposted it (F.23). */
export const REPOSTS_TAB = "reposts";

export const PEOPLE_PAGE_SIZE = 30;
export const MAX_PEOPLE_PAGE_SIZE = 50;

export type PeopleTab = {
  /** "comments", "reposts", or a reaction key ("hug"). */
  key: string;
  /** "Comments", "Reposts", or the reaction's accessible name ("Hug"). */
  label: string;
  /** The reaction's emoji; null for Comments and Reposts. */
  emoji: string | null;
  count: number;
};

export type PostPerson = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

/** The route's answer. */
export type PostPeoplePage = {
  tab: string;
  tabs: PeopleTab[];
  people: PostPerson[];
  /** Pass back as ?cursor= for the next page; null at the end. */
  nextCursor: string | null;
};

function tabCount(counts: Record<string, unknown> | null | undefined, key: string): number {
  const n = Number(counts?.[key]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Comments, then each reaction someone left (count above 0), most used
 * first (ties in picker order), then Reposts. A reaction tab the caller
 * asked for (`current`) stays even at 0, so a page always has its tab.
 */
export function peopleTabs(
  counts: Record<string, unknown> | null | undefined,
  current?: string | null,
): PeopleTab[] {
  const reactions = REACTION_KEYS.map((key, order) => ({ key, order, count: tabCount(counts, key) }))
    .filter((r) => r.count > 0 || r.key === current)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map((r): PeopleTab => {
      const def = reactionByKey(r.key)!;
      return { key: r.key, label: def.label, emoji: def.emoji, count: r.count };
    });
  return [
    { key: COMMENTS_TAB, label: "Comments", emoji: null, count: tabCount(counts, COMMENTS_TAB) },
    ...reactions,
    { key: REPOSTS_TAB, label: "Reposts", emoji: null, count: tabCount(counts, REPOSTS_TAB) },
  ];
}

/** "comments", "reposts" or any reaction key. */
export function isPeopleTab(tab: unknown): tab is string {
  return typeof tab === "string" && (tab === COMMENTS_TAB || tab === REPOSTS_TAB || isReactionKey(tab));
}

/** The first reaction tab (most used), else Comments: where "who reacted" opens. */
export function firstReactionTab(tabs: readonly PeopleTab[]): string {
  return tabs.find((t) => t.emoji !== null)?.key ?? COMMENTS_TAB;
}

/** The page size from ?limit= (default 30, 1 to 50). */
export function peoplePageSize(raw: unknown): number {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  if (!Number.isInteger(n)) return PEOPLE_PAGE_SIZE;
  return Math.min(Math.max(n, 1), MAX_PEOPLE_PAGE_SIZE);
}

export type PeopleCursor = { at: string; userId: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opaque to clients: "<ISO time>_<user id>". */
export function encodePeopleCursor(cursor: PeopleCursor): string {
  return `${cursor.at}_${cursor.userId}`;
}

export function decodePeopleCursor(raw: unknown): PeopleCursor | null {
  if (typeof raw !== "string") return null;
  const i = raw.lastIndexOf("_");
  if (i <= 0) return null;
  const at = raw.slice(0, i);
  const userId = raw.slice(i + 1);
  if (!UUID_RE.test(userId)) return null;
  const time = Date.parse(at);
  // '-infinity' is how the database orders a reaction without a time.
  if (Number.isNaN(time) && at !== "-infinity") return null;
  return { at, userId };
}
