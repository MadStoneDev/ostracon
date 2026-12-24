/**
 * Profile tabs and the lists behind them (docs/api.md › Profiles): Posts,
 * Stories and Reacted (GET /api/me/reacted for yours, GET
 * /api/users/:id/reacted for someone else's). Reacted shows to everyone
 * who can see the profile unless its owner turned off "Show posts I've
 * reacted to" (Settings › Privacy, on by default; the database enforces
 * it, migration 024). Since F.39 Drafts (GET /api/me/drafts) has its own
 * page (the drawer, and Write's header), and Communities is a link in the
 * profile header ("3 communities"). Pure, for both apps and `node --test`.
 */

export const PROFILE_TABS = ["posts", "stories", "reacted"] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

/**
 * The privacy setting (profile_private.settings) behind other people's view
 * of your Reacted tab. Missing means on.
 */
export const SHOW_REACTED_SETTING = "show_reacted_posts";

export const SHOW_REACTED_COPY = {
  label: "Show posts I've reacted to",
  hint: "Turned off, only you see your Reacted tab.",
  hidden: "Only they can see the posts they've reacted to.",
} as const;

/** Whether settings let other people see the Reacted tab (on unless set to false). */
export function showsReactedPosts(settings: Record<string, unknown> | null | undefined): boolean {
  return settings?.[SHOW_REACTED_SETTING] !== false;
}

export const PROFILE_TAB_LABELS: Record<ProfileTab, string> = {
  posts: "Posts",
  stories: "Stories",
  reacted: "Reacted",
};

/**
 * The tabs a viewer gets on a profile, in order. Visitors get Reacted when
 * its owner shows it (`reactedVisible`, from the profile's API).
 */
export function profileTabs(own: boolean, reactedVisible = true): ProfileTab[] {
  return PROFILE_TABS.filter((t) => own || t !== "reacted" || reactedVisible);
}

export function isProfileTab(value: unknown): value is ProfileTab {
  return typeof value === "string" && (PROFILE_TABS as readonly string[]).includes(value);
}

/**
 * Old `?tab=` values that are pages now (F.39): /profile?tab=drafts opens
 * Drafts, ?tab=communities the profile's communities.
 */
export function movedProfileTab(tab: unknown, username: string): string | null {
  if (tab === "drafts") return DRAFTS_PATH;
  if (tab === "communities") return profileCommunitiesPath(username);
  return null;
}

/** The website's Drafts page (and the app's /drafts). */
export const DRAFTS_PATH = "/profile/drafts";

export function profileCommunitiesPath(username: string): string {
  return `/profile/${username}/communities`;
}

/** The profile header's link beside followers and following: "3 communities". */
export function communitiesLinkLabel(n: number): string {
  return `${n} ${n === 1 ? "community" : "communities"}`;
}

/** Write's header link: "Drafts 3" (just "Drafts" with none or unknown). */
export const DRAFTS_LINK = "Drafts";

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

/** What a draft becomes when published: a post, a post in a thread, or a chapter. */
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
  /** The thread it's in (F.39: a draft from the old Thread mode opens as a Post with it picked). */
  seriesSlug?: string | null;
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
  /** "Allow reposts" as saved (F.30). */
  allowReposts: boolean;
  /** Marked sensitive (F.32): send it back as isSensitive when publishing. */
  isSensitive: boolean;
  /** A quote draft: the post it quotes, else null (F.30). */
  quoteOf: string | null;
  /** The version you're reading: send it back as `revision` with the save (F.35). */
  revision?: number;
  tags: string[];
};

export type DraftsPage = {
  drafts: DraftSummary[];
  nextCursor: string | null;
  /** How many drafts you have in all (Write's "Drafts" link, F.39). */
  total?: number;
};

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
