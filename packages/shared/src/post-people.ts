/**
 * Who commented on a post or reacted to it (F.18; grouped by reaction since
 * F.32): the Who reacted sheet behind a long press on the reaction bar
 * (web: right-click or long press), and its route GET /api/posts/:id/people
 * (docs/api.md). Tabs (F.33): All (everyone who reacted), then one per
 * reaction the post has, most used first, then Comments, then Reposts, with
 * counts. People on the reaction tabs carry their reaction. The database
 * (fragment_people(), fragment_people_counts(), migration 029) leaves out
 * the anonymous placeholder and anyone the viewer blocked or muted, in the
 * lists and the counts alike. Import-free for `node --test`.
 */
import { REACTION_KEYS, isReactionKey, reactionByKey } from "./reactions.ts";

export const COMMENTS_TAB = "comments";
/** Everyone who reacted, whatever with (F.33): the "All" tab. */
export const REACTIONS_TAB = "reactions";
/** Who reposted it (F.23). */
export const REPOSTS_TAB = "reposts";

export const PEOPLE_PAGE_SIZE = 30;
export const MAX_PEOPLE_PAGE_SIZE = 50;

export type PeopleTab = {
  /** "reactions" (All), "comments", "reposts", or a reaction key ("hug"). */
  key: string;
  /** "All", "Comments", "Reposts", or the reaction's accessible name ("Hug"). */
  label: string;
  /** The reaction's emoji; null for All, Comments and Reposts. */
  emoji: string | null;
  count: number;
};

export type PostPerson = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Their reaction's key on All and the reaction tabs (F.33); null on Comments and Reposts. */
  reaction: string | null;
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
 * All, then each reaction someone left (count above 0), most used first
 * (ties in picker order), then Comments, then Reposts. A reaction tab the
 * caller asked for (`current`) stays even at 0, so a page always has its tab.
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
    { key: REACTIONS_TAB, label: "All", emoji: null, count: tabCount(counts, REACTIONS_TAB) },
    ...reactions,
    { key: COMMENTS_TAB, label: "Comments", emoji: null, count: tabCount(counts, COMMENTS_TAB) },
    { key: REPOSTS_TAB, label: "Reposts", emoji: null, count: tabCount(counts, REPOSTS_TAB) },
  ];
}

/** "reactions", "comments", "reposts" or any reaction key. */
export function isPeopleTab(tab: unknown): tab is string {
  return (
    typeof tab === "string" &&
    (tab === REACTIONS_TAB || tab === COMMENTS_TAB || tab === REPOSTS_TAB || isReactionKey(tab))
  );
}

/** The tab's label before the counts have loaded ("All", "Comments", "Hug"). */
export function peopleTabLabel(tab: string): string {
  if (tab === REACTIONS_TAB) return "All";
  if (tab === COMMENTS_TAB) return "Comments";
  if (tab === REPOSTS_TAB) return "Reposts";
  return reactionByKey(tab)?.label ?? "";
}

/** Tabs to show before the first page has answered: the one asked for. */
export function placeholderPeopleTabs(tab: string): PeopleTab[] {
  return [{ key: tab, label: peopleTabLabel(tab), emoji: reactionByKey(tab)?.emoji ?? null, count: 0 }];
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
