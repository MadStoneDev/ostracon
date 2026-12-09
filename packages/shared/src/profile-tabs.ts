/**
 * Profile tabs and the two private lists behind them (docs/api.md ›
 * Profiles): Drafts (GET /api/me/drafts) and Reacted (GET /api/me/reacted).
 * Only the account itself sees either. Pure, for both apps and `node --test`.
 */

export const PROFILE_TABS = ["posts", "stories", "communities", "reacted", "drafts"] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

/** Tabs only the profile's owner sees. */
export const OWN_PROFILE_TABS: readonly ProfileTab[] = ["reacted", "drafts"];

export const PROFILE_TAB_LABELS: Record<ProfileTab, string> = {
  posts: "Posts",
  stories: "Stories",
  communities: "Communities",
  reacted: "Reacted",
  drafts: "Drafts",
};

/** The tabs a viewer gets on a profile, in order. */
export function profileTabs(own: boolean): ProfileTab[] {
  return PROFILE_TABS.filter((t) => own || !OWN_PROFILE_TABS.includes(t));
}

export function isProfileTab(value: unknown): value is ProfileTab {
  return typeof value === "string" && (PROFILE_TABS as readonly string[]).includes(value);
}

export const PROFILE_LIST_PAGE_SIZE = 20;
/** Below the database's cap of 50, so one more row can show there's a next page. */
export const PROFILE_LIST_MAX_PAGE_SIZE = 40;

/** `?limit=`: 1 to 40, default 20. */
export function profileListLimit(raw: string | null | undefined): number {
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n)) return PROFILE_LIST_PAGE_SIZE;
  return Math.min(Math.max(n, 1), PROFILE_LIST_MAX_PAGE_SIZE);
}

/**
 * Keyset cursor for both lists: a time and an id, as `<timestamp>_<uuid>`.
 * The timestamp is kept exactly as the database gave it (microseconds), so
 * no row is skipped between pages.
 */
export type ProfileListCursor = { at: string; id: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeProfileCursor(c: ProfileListCursor): string {
  return `${c.at}_${c.id}`;
}

export function decodeProfileCursor(raw: string | null | undefined): ProfileListCursor | null {
  if (!raw) return null;
  const cut = raw.lastIndexOf("_");
  if (cut <= 0) return null;
  // A "+" in a query string can arrive as a space.
  const at = raw.slice(0, cut).trim().replace(/ (\d\d:?\d\d)$/, "+$1");
  const id = raw.slice(cut + 1);
  if (!UUID_RE.test(id) || !/^\d{4}-\d\d-\d\d[T ][\d:.]+(Z|[+-]\d\d:?\d\d)?$/.test(at) || Number.isNaN(Date.parse(at))) return null;
  return { at, id: id.toLowerCase() };
}

/** What a draft becomes when published. */
export type DraftKind = "post" | "thread" | "chapter";

/** A row of the Drafts tab. */
export type DraftSummary = {
  id: string;
  kind: DraftKind;
  title: string | null;
  /** The start of the text, without markup (up to 200 characters). */
  excerpt: string;
  storyId: string | null;
  storyTitle: string | null;
  seriesTitle: string | null;
  communityId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One draft with what the composer needs to carry on with it. */
export type DraftDetail = DraftSummary & {
  content: string;
  commentsOpen: boolean;
  reactionsOpen: boolean;
  isNsfw: boolean;
  isAnonymous: boolean;
  visibility: "public" | "followers" | "mutuals" | "ghost";
  contentWarning: string | null;
  seriesPosition: number | null;
  tags: string[];
};

export type DraftsPage = { drafts: DraftSummary[]; nextCursor: string | null };

/** A row of the Reacted tab: the post id, your reaction, and when. */
export type ReactedItem = { postId: string; reaction: string; reactedAt: string };

export type ReactedPage = { items: ReactedItem[]; nextCursor: string | null };

export function draftKind(row: { story_id?: string | null; series_slug?: string | null }): DraftKind {
  if (row.story_id) return "chapter";
  if (row.series_slug) return "thread";
  return "post";
}

export const DRAFT_KIND_LABELS: Record<DraftKind, string> = {
  post: "Post",
  thread: "Thread",
  chapter: "Chapter",
};

/** The line under a draft's title: what it is and where it goes. */
export function draftContext(d: Pick<DraftSummary, "kind" | "storyTitle" | "seriesTitle">): string {
  if (d.kind === "chapter") return d.storyTitle ? `Chapter of ${d.storyTitle}` : "Story chapter";
  if (d.kind === "thread") return d.seriesTitle ? `Thread: ${d.seriesTitle}` : "Thread";
  return "Post";
}
