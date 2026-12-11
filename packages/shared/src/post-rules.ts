/**
 * Post options shared by the post form and the server
 * (apps/web/src/lib/server/posts.ts). Import-free for `node --test`.
 */

export const MAX_CONTENT_WARNING_LENGTH = 60;

/**
 * A content warning as stored: trimmed, inner whitespace collapsed, null when
 * empty. Returns an error message when it's too long.
 */
export function normaliseContentWarning(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: "Content warning must be text" };
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return { ok: true, value: null };
  if ([...text].length > MAX_CONTENT_WARNING_LENGTH) {
    return {
      ok: false,
      error: `Content warning must be ${MAX_CONTENT_WARNING_LENGTH} characters or less`,
    };
  }
  return { ok: true, value: text };
}

/** Visibilities an anonymous post can have (others need the author). */
export const ANONYMOUS_VISIBILITIES = ["public", "ghost"] as const;

/**
 * Why these options can't go together, or null. Anonymous posts can't be
 * part of a thread or a story (both are grouped by author) and can't be
 * limited to followers or mutuals (that needs the author).
 */
export function anonymousConflict(opts: {
  isAnonymous: boolean;
  visibility?: string | null;
  seriesTitle?: string | null;
  storyId?: string | null;
}): string | null {
  if (!opts.isAnonymous) return null;
  if (opts.storyId) {
    return "Stories can't be anonymous";
  }
  if (opts.seriesTitle && opts.seriesTitle.trim()) {
    return "Anonymous posts can't be part of a thread";
  }
  const v = opts.visibility ?? "public";
  if (!(ANONYMOUS_VISIBILITIES as readonly string[]).includes(v)) {
    return "Anonymous posts are visible to everyone (or by link only), not just followers or mutuals";
  }
  return null;
}

/** "1 comment", "9 comments" (text only, no icon: F.18). */
export function commentCountLabel(count: number): string {
  const n = Math.max(0, Math.floor(count || 0));
  return `${n} ${n === 1 ? "comment" : "comments"}`;
}

/**
 * The comments line under a post: "9 comments", or with comments off
 * "Comments off" ("9 comments · Comments off" when some were left first).
 */
export function commentsLine(open: boolean, count: number): string {
  if (open) return commentCountLabel(count);
  return count > 0 ? `${commentCountLabel(count)} · Comments off` : "Comments off";
}

// ---------------------------------------------------------------------------
// The meta line, reposts and sharing (F.23, Feed.dc.html)
// ---------------------------------------------------------------------------

/**
 * Who can see a post that isn't public, as the meta line says it after a
 * lock: "Followers", "Mutuals", "Link only" ("Members" for a members-only
 * post). null for public posts, which show nothing.
 */
export function visibilityLabel(visibility: string | null | undefined): string | null {
  switch (visibility) {
    case "followers":
      return "Followers";
    case "mutuals":
      return "Mutuals";
    case "ghost":
      return "Link only";
    case "members":
      return "Members";
    default:
      return null;
  }
}

/** The lock's accessible name: "Only your followers can see this". */
export function visibilityDescription(visibility: string | null | undefined): string | null {
  switch (visibility) {
    case "followers":
      return "Only your followers can see this";
    case "mutuals":
      return "Only mutual followers can see this";
    case "ghost":
      return "Only people with the link can see this";
    case "members":
      return "Only members can see this";
    default:
      return null;
  }
}

/**
 * Can this post be reposted or quoted? Public, not anonymous, and the
 * author allows reposts (on by default). The database checks the same
 * (migration 022). Your own posts can be quoted but not reposted.
 */
export function canRepost(post: {
  visibility?: string | null;
  isAnonymous?: boolean;
  allowReposts?: boolean;
}): boolean {
  return (post.visibility ?? "public") === "public" && !post.isAnonymous && post.allowReposts !== false;
}

/** The repost sheet's first choice: "Repost", or "Undo repost" once you have. */
export function repostActionLabel(reposted: boolean): string {
  return reposted ? "Undo repost" : "Repost";
}

/** "Juno reposted" (or "You reposted"). */
export function repostedByLine(name: string, isYou = false): string {
  return isYou ? "You reposted" : `${name} reposted`;
}

/** What a quote card says when the original can't be shown. */
export const QUOTE_UNAVAILABLE = "This post isn't available";

/** The site every share link points at. */
export const SITE_ORIGIN = "https://ostracon.app";

/** A post's address on ostracon.app, for the share sheet and copy link. */
export function postShareUrl(postId: string): string {
  return `${SITE_ORIGIN}/post/${encodeURIComponent(postId)}`;
}

/** Was the post edited after it went live? (editedAt set: "· edited".) */
export function isEdited(post: { editedAt?: string | null }): boolean {
  return !!post.editedAt;
}

// ---------------------------------------------------------------------------
// Covers, menus and confirmations: the same words on web and in the app
// ---------------------------------------------------------------------------

/** What hides a post's text until it's tapped, in order: a muted tag, a content warning, NSFW. */
export type PostCover = { kind: "muted"; tags: string[] } | { kind: "cw"; warning: string } | { kind: "nsfw" };

/** "Content warning: grief" over "Tap to read". */
export function postCoverLabel(cover: PostCover): { title: string; action: string } {
  switch (cover.kind) {
    case "muted":
      return { title: `Has a tag you've muted: ${cover.tags.join(", ")}`, action: "Show anyway" };
    case "cw":
      return { title: `Content warning: ${cover.warning}`, action: "Tap to read" };
    case "nsfw":
      return { title: "Marked sensitive", action: "Tap to show" };
  }
}

/** The post's "…" button (PostDetail.dc.html). */
export const POST_OPTIONS_LABEL = "Post options";

export const DELETE_POST_CONFIRM = {
  title: "Delete this post?",
  body: "It's removed for everyone. This can't be undone.",
  confirm: "Delete",
  done: "Post deleted",
} as const;

/** Deleting your comment (its replies go with a top-level comment). */
export function deleteCommentConfirm(isReply: boolean): { title: string; body: string; confirm: string } {
  return {
    title: "Delete this comment?",
    body: isReply
      ? "It's removed for everyone. This can't be undone."
      : "It's removed for everyone, with any replies. This can't be undone.",
    confirm: "Delete",
  };
}

/** Blocking someone from a post's menu. */
export function blockConfirm(name: string): { title: string; body: string; confirm: string; done: string } {
  return {
    title: `Block ${name}?`,
    body: "You won't see each other's posts, and neither of you can message the other.",
    confirm: "Block",
    done: `Blocked ${name}`,
  };
}

/** The toast after muting someone from a post's menu. */
export function mutedToast(name: string): string {
  return `Muted ${name}`;
}

/** The toasts after saving a post, or taking it out of Saved. */
export function savedToast(saved: boolean): string {
  return saved ? "Saved" : "Removed from Saved";
}

/** When a reaction can't be set. */
export const REACTIONS_OFF_NOTE = "Reactions are off for this post.";
export const REACTION_FAILED_NOTE = "Couldn't save that reaction.";

/** Under a post whose author turned comments off. */
export function commentsOffNote(count: number): string {
  return `The author turned comments off for this post.${count > 0 ? " Earlier comments are still shown." : ""}`;
}

/** A post with no comments yet (comments open). */
export const NO_COMMENTS_YET = "No comments yet. Say something kind.";

/** A post that can't be shown (deleted, or not for you). */
export const POST_UNAVAILABLE = {
  title: "This post isn't available",
  body: "It may have been deleted, or it's not visible to you.",
} as const;

/**
 * The composer's option switches and the line under each (Write.dc.html):
 * the same on web and in the app.
 */
export const WRITE_OPTION_HINTS = {
  anonymous: "Your name is hidden from everyone. Only you and staff know it's yours.",
  anonymousUnavailable: "Only for posts everyone (or anyone with the link) can see.",
  commentsOn: "People can reply",
  commentsOff: "Reactions only",
  repostsOn: "People can repost and quote it",
  repostsOff: "No reposts or quotes",
  repostsUnavailable: "Only public posts with your name can be reposted",
  reactionsOn: "People can react",
  reactionsOff: "Reactions are off for this post",
  cwOn: "Readers tap to open it",
  cwOff: "Add one for heavy topics",
  cwPlaceholder: "e.g. grief, self-harm",
  nsfw: "Hidden unless readers opt in on the web",
} as const;
