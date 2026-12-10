/**
 * Who commented on a post or reacted to it (F.18): the people sheet behind a
 * long press on a reaction (web: right-click or long press), and its route
 * GET /api/posts/:id/people (docs/api.md). Tabs: Comments first, then each
 * reaction of the post's current set, then Reposts, with counts. The database
 * (fragment_people(), fragment_people_counts(), migration 019) leaves out
 * the anonymous placeholder and anyone the viewer blocked or muted, in the
 * lists and the counts alike. Import-free for `node --test`.
 */
import { REACTION_SETS, isReactionInSet, type ReactionIconName, type ReactionSetId } from "./reactions.ts";

export const COMMENTS_TAB = "comments";
/** Who reposted it (F.23). */
export const REPOSTS_TAB = "reposts";

export const PEOPLE_PAGE_SIZE = 30;
export const MAX_PEOPLE_PAGE_SIZE = 50;

export type PeopleTab = {
  /** "comments", "reposts", or a reaction key ("vent.hug"). */
  key: string;
  label: string;
  /** The reaction's icon; null for Comments and Reposts. */
  icon: ReactionIconName | null;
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

/** Comments, then the set's reactions in display order, then Reposts, with counts. */
export function peopleTabs(
  setId: ReactionSetId,
  counts: Record<string, unknown> | null | undefined,
): PeopleTab[] {
  const count = (key: string) => {
    const n = Number(counts?.[key]);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };
  return [
    { key: COMMENTS_TAB, label: "Comments", icon: null, count: count(COMMENTS_TAB) },
    ...REACTION_SETS[setId].reactions.map((r) => ({ key: r.key, label: r.label, icon: r.icon, count: count(r.key) })),
    { key: REPOSTS_TAB, label: "Reposts", icon: null, count: count(REPOSTS_TAB) },
  ];
}

/** "comments", "reposts" or a reaction of the post's current set. */
export function isPeopleTab(tab: unknown, setId: ReactionSetId): tab is string {
  return typeof tab === "string" && (tab === COMMENTS_TAB || tab === REPOSTS_TAB || isReactionInSet(tab, setId));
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
