/**
 * How a post shows to its reader: content warnings, NSFW, muted tags,
 * anonymity, "mine". The rules from docs/api.md (Post rules).
 * Pure, for `node --test`.
 */
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import { reactionSetFor, type ReactionSetId } from "@ostracon/shared/reactions";
import { personName } from "@ostracon/shared/display-name";
import { QUOTE_UNAVAILABLE, isEdited, visibilityDescription, visibilityLabel } from "@ostracon/shared/post-rules";
import type { QuotedPost } from "@ostracon/shared/feeds";

export type ViewerSettings = {
  /** profile_private.settings.expand_content_warnings (default false). */
  expandContentWarnings: boolean;
  /** profile_private.settings.blur_sensitive_content (default true). */
  blurNsfw: boolean;
};

export const DEFAULT_VIEWER_SETTINGS: ViewerSettings = { expandContentWarnings: false, blurNsfw: true };

export function viewerSettingsFrom(settings: Record<string, unknown> | null | undefined): ViewerSettings {
  const s = settings ?? {};
  return {
    expandContentWarnings: s.expand_content_warnings === true,
    blurNsfw: s.blur_sensitive_content !== false,
  };
}

export type PostLike = {
  isOwn: boolean;
  isNsfw: boolean;
  contentWarning: string | null;
  mutedTags?: string[] | null;
};

/**
 * What covers the post's text, outermost first. The reader taps through each:
 * muted tag ("Show anyway"), then the content warning, then the NSFW blur.
 */
export type Cover =
  | { kind: "muted"; tags: string[] }
  | { kind: "cw"; warning: string }
  | { kind: "nsfw" };

export function coversFor(post: PostLike, viewer: ViewerSettings): Cover[] {
  if (post.isOwn) return [];
  const covers: Cover[] = [];
  const muted = (post.mutedTags ?? []).filter(Boolean);
  if (muted.length) covers.push({ kind: "muted", tags: muted });
  const cw = (post.contentWarning ?? "").trim();
  if (cw && !viewer.expandContentWarnings) covers.push({ kind: "cw", warning: cw });
  if (post.isNsfw && viewer.blurNsfw) covers.push({ kind: "nsfw" });
  return covers;
}

/** "Content warning: grief · Tap to read". */
export function coverLabel(cover: Cover): { title: string; action: string } {
  switch (cover.kind) {
    case "muted":
      return { title: `Has a tag you've muted: ${cover.tags.join(", ")}`, action: "Show anyway" };
    case "cw":
      return { title: `Content warning: ${cover.warning}`, action: "Tap to read" };
    case "nsfw":
      return { title: "Marked sensitive", action: "Tap to show" };
  }
}

export function isAnonymousPost(userId: string | null | undefined): boolean {
  return userId === ANONYMOUS_USER_ID;
}

/**
 * A post is mine when I'm its user, or (anonymous) a fragment_authors row
 * came back for it: only its author can read that row.
 */
export function isMine(post: { userId: string | null }, viewerId: string, authoredIds: ReadonlySet<string> | null, postId: string): boolean {
  if (post.userId === viewerId) return true;
  return isAnonymousPost(post.userId) && !!authoredIds?.has(postId);
}

/** Who you may report, follow, block or message from a post: never the placeholder. */
export function canActOnAuthor(authorId: string | null | undefined, viewerId: string): boolean {
  return !!authorId && authorId !== viewerId && !isAnonymousPost(authorId);
}

/** The reaction set a post shows (NSFW wins, then thread/story, else vent). */
export function postReactionSet(post: { postType?: string | null; isNsfw?: boolean | null }): ReactionSetId {
  return reactionSetFor(post);
}

/** The author's one name (display name, else "@handle"), or "Anonymous". */
export function authorLine(author: { username?: string | null; displayName?: string | null } | null, anonymous: boolean): string {
  if (anonymous || !author) return "Anonymous";
  return personName(author.displayName, author.username);
}

/** The line above a chapter or thread post: "The Lighthouse Keeper · Ch. 4". */
export function kickerFor(post: { story?: { title: string; chapter: number | null } | null; threadTitle?: string | null }): string | null {
  if (post.story) return post.story.chapter ? `${post.story.title} · Ch. ${post.story.chapter}` : post.story.title;
  if (post.threadTitle) return `Thread · ${post.threadTitle}`;
  return null;
}

/** Drop posts already shown (Discover's counts can shift between pages). */
export function mergePage<T extends { id: string }>(existing: T[], page: T[]): T[] {
  const seen = new Set(existing.map((p) => p.id));
  return [...existing, ...page.filter((p) => !seen.has(p.id) && (seen.add(p.id), true))];
}

/**
 * Should a Realtime INSERT on fragments count toward Following's "new posts"
 * banner? (api.md: published, not ghost, not yours, someone you follow or a
 * community you've joined.)
 */
export function countsAsNewFollowingPost(
  row: {
    user_id: string | null;
    community_id: string | null;
    is_draft: boolean | null;
    published_at: string | null;
    visibility: string | null;
    is_anonymous?: boolean | null;
  },
  viewerId: string,
  following: ReadonlySet<string>,
  communities: ReadonlySet<string>,
  now: Date = new Date(),
): boolean {
  if (row.is_draft) return false;
  if (row.published_at && new Date(row.published_at) > now) return false;
  if (row.visibility === "ghost") return false;
  if (row.user_id === viewerId) return false;
  if (row.community_id && communities.has(row.community_id)) return true;
  // Anonymous posts by people you follow are never in Following.
  if (row.is_anonymous || isAnonymousPost(row.user_id)) return false;
  return !!row.user_id && following.has(row.user_id);
}

// ---------------------------------------------------------------------------
// F.23: the meta line, quote cards, reposts
// ---------------------------------------------------------------------------

/**
 * After the time in a post's meta line (Feed.dc.html): the community, then
 * a lock with who can see it (not for public posts), then "edited".
 */
export function metaParts(post: {
  community?: { name: string } | null;
  visibility?: string | null;
  editedAt?: string | null;
}): { community: string | null; lock: { label: string; description: string } | null; edited: boolean } {
  const label = visibilityLabel(post.visibility);
  const description = visibilityDescription(post.visibility);
  return {
    community: post.community?.name ?? null,
    lock: label ? { label, description: description ?? label } : null,
    edited: isEdited(post),
  };
}

/**
 * What a quote card shows. An original behind a content warning or the NSFW
 * blur shows the warning instead of its words (open it to read).
 */
export function quoteCardText(
  quote: QuotedPost | null | undefined,
  viewer: ViewerSettings,
): { available: false; text: string } | { available: true; author: string; title: string | null; body: string; covered: boolean } | null {
  if (!quote) return null;
  if (!quote.available) return { available: false, text: QUOTE_UNAVAILABLE };
  const cw = (quote.contentWarning ?? "").trim();
  const covered = (!!cw && !viewer.expandContentWarnings) || (quote.isNsfw && viewer.blurNsfw);
  const body = covered ? (cw ? `Content warning: ${cw}` : "Marked sensitive") : quote.excerpt;
  return {
    available: true,
    author: personName(quote.author.displayName, quote.author.username),
    title: covered ? null : quote.title,
    body,
    covered,
  };
}

/** The repost sheet: Repost (or Undo repost; never on your own post), Quote post. */
export function repostChoices(post: { isOwn: boolean; viewerReposted?: boolean }): ("repost" | "quote")[] {
  return post.isOwn && !post.viewerReposted ? ["quote"] : ["repost", "quote"];
}

/** A post after reposting or undoing it (optimistic and confirmed). */
export function withReposted<P extends { viewerReposted?: boolean; repostCount?: number }>(post: P, reposted: boolean): P {
  if (!!post.viewerReposted === reposted) return post;
  const count = Math.max(0, (post.repostCount ?? 0) + (reposted ? 1 : -1));
  return { ...post, viewerReposted: reposted, repostCount: count };
}
