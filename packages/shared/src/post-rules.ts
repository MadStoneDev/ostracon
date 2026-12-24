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

/** Who can see a post (fragments.visibility). "ghost" is Link only. */
export type PostVisibility = "public" | "followers" | "mutuals" | "ghost";

/**
 * Why these options can't go together, or null. Anonymous posts can't be
 * part of a thread or a story (both show the author's name) and can't be
 * limited to followers or mutuals (that needs the author). The server
 * refuses these whatever a client sends, and so does the database
 * (fragments_anonymous_rules, migrations 007 and 009).
 */
export function anonymousConflict(opts: {
  isAnonymous: boolean;
  visibility?: string | null;
  seriesTitle?: string | null;
  storyId?: string | null;
}): string | null {
  if (!opts.isAnonymous) return null;
  if (opts.storyId) {
    return "Stories show your name, so a chapter can't be anonymous.";
  }
  if (opts.seriesTitle && opts.seriesTitle.trim()) {
    return "Threads show your name, so an anonymous post can't be part of one.";
  }
  const v = opts.visibility ?? "public";
  if (!(ANONYMOUS_VISIBILITIES as readonly string[]).includes(v)) {
    return "Anonymous posts can be Public or Link only, not Followers or Mutuals.";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Archived posts (G.2)
// ---------------------------------------------------------------------------

/**
 * fragments.visibility of a post whose community was deleted (migration
 * 037): only its writer sees it, on their own profile. Nobody can pick it,
 * and it never changes back.
 */
export const ARCHIVED_VISIBILITY = "archived";

/** Beside the lock on an archived post, and on an archived chapter. */
export const ARCHIVED_LABEL = "Archived · community deleted";
export const ARCHIVED_DESCRIPTION = "Its community was deleted, so only you can see this";
/** Trying to edit, pin or schedule one. */
export const ARCHIVED_NO_EDIT = "This post's community was deleted, so it's archived and can't be changed. You can still delete it.";

export function isArchived(visibility: string | null | undefined): boolean {
  return visibility === ARCHIVED_VISIBILITY;
}

// ---------------------------------------------------------------------------
// Who can see it, and who it's from (F.30): the same words on web and in
// the app, and a question before a change that shows the post to more
// people or puts your name on it.
// ---------------------------------------------------------------------------

/** The audience picker, in order: a label and the line under it. */
export const VISIBILITY_OPTIONS: readonly { value: PostVisibility; label: string; detail: string }[] = [
  { value: "public", label: "Public", detail: "Any signed-in member, in feeds and search" },
  { value: "followers", label: "Followers", detail: "Only people who follow you" },
  { value: "mutuals", label: "Mutuals", detail: "Only people you follow who follow you back" },
  { value: "ghost", label: "Link only", detail: "Not in feeds or search" },
];

/** "Public", "Followers", "Mutuals" or "Link only". */
export function audienceLabel(visibility: string | null | undefined): string {
  return VISIBILITY_OPTIONS.find((o) => o.value === visibility)?.label ?? "Public";
}

/** Shown wherever Link only is chosen. */
export const LINK_ONLY_NOTE = "Anyone with the link who is signed in can read it, and links can be forwarded.";

/** Who can read posts at all: the landing page, /info, the store listing. */
export const MEMBERS_ONLY_NOTE = "Only signed-in members can read posts. Public posts can reach any member.";

/**
 * The line beside the send button: who it's from and who can see it,
 * "Anonymous · Public" or "@saltandsignal · Followers".
 */
export function postingSummary(opts: {
  username: string | null | undefined;
  anonymous: boolean;
  visibility: string | null | undefined;
}): string {
  const who = opts.anonymous ? "Anonymous" : opts.username ? `@${opts.username}` : "You";
  return `${who} · ${audienceLabel(opts.visibility)}`;
}

/**
 * Turning Anonymous on while the post is for Followers or Mutuals: the
 * writer has to pick a wider audience first (or cancel). Nothing changes
 * until they pick.
 */
export function anonymousNeedsAudience(visibility: string | null | undefined): boolean {
  return !(ANONYMOUS_VISIBILITIES as readonly string[]).includes(visibility ?? "public");
}

export const ANONYMOUS_AUDIENCE_PROMPT = {
  title: "Anonymous posts can be Public or Link only",
  body: "Followers and Mutuals need your name. Pick who can see it, or keep your name on it.",
  public: "Public",
  linkOnly: "Link only",
  cancel: "Cancel",
} as const;

/** Notifications already delivered can't be taken back (F.35). */
export const ALREADY_NOTIFIED_NOTE = "People who were already notified may have seen your name.";

/**
 * Turning Anonymous on for a post that's already published with your name:
 * ask first (F.35). When the audience has to change too, only the audience
 * question shows, with the note added (anonymousAudienceBody).
 */
export function anonymousAfterPublishing(opts: { published: boolean; savedAnonymous: boolean }): boolean {
  return opts.published && !opts.savedAnonymous;
}

export const ANONYMOUS_AFTER_PUBLISHING_PROMPT = {
  title: "Make this post anonymous?",
  body: `Your name comes off the post, your comments on it and its notifications. ${ALREADY_NOTIFIED_NOTE}`,
  confirm: "Make it anonymous",
  cancel: "Keep my name",
} as const;

/** ANONYMOUS_AUDIENCE_PROMPT's body, with the note for a published post. */
export function anonymousAudienceBody(published: boolean): string {
  return published ? `${ANONYMOUS_AUDIENCE_PROMPT.body} ${ALREADY_NOTIFIED_NOTE}` : ANONYMOUS_AUDIENCE_PROMPT.body;
}

/**
 * An edit says which version of the post it started from (`revision`). When
 * the post has changed since, it's refused with 409 and this code, and
 * nothing is saved (F.35).
 */
export const POST_CHANGED_CODE = "post_changed";
export const POST_CHANGED_MESSAGE = "This post changed. Reload to see the latest.";

/**
 * Switching an anonymous post to Story puts your name on it: ask first.
 * (Back to a single post, or anything without anonymity, needs no
 * question.)
 */
export function modeRevealsName(anonymous: boolean, from: string, to: string): boolean {
  return anonymous && from === "vent" && to !== "vent";
}

/**
 * Picking a thread for an anonymous post puts your name on it (F.39):
 * the same question (revealNamePrompt), never a silent change. "Not in a
 * thread" reveals nothing.
 */
export function threadRevealsName(anonymous: boolean, pickingThread: boolean): boolean {
  return anonymous && pickingThread;
}

export function revealNamePrompt(username: string | null | undefined): {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
} {
  const who = username ? `@${username}` : "yourself";
  return {
    title: `Threads and stories show your name. Post as ${who}?`,
    body: "It stops being anonymous. Who can see it stays as it is.",
    confirm: "Switch",
    cancel: "Cancel",
  };
}

// ---------------------------------------------------------------------------
// Quotes kept in drafts (F.30)
// ---------------------------------------------------------------------------

/**
 * Sensitive posts (F.32). A post or chapter going live (new, edited, a
 * draft published, or scheduled) whose text has crisis wording, not marked
 * sensitive and not yet confirmed by the writer, is refused with 409 and
 * this code; nothing is saved. The client asks the writer
 * (CONFIRM_SENSITIVE_PROMPT) and sends it again: "Mark sensitive and post"
 * with `isSensitive: true`, "Post as is" with `sensitiveConfirmed: true`
 * (F.33: the composers send `isSensitive` every time, so `false` alone
 * isn't an answer).
 */
export const CONFIRM_SENSITIVE_CODE = "confirm_sensitive";

/** The composers' bottom sheet (F.33). */
export const CONFIRM_SENSITIVE_PROMPT = {
  error: "Before this goes up, choose whether to mark it as sensitive.",
  title: "This sounds like a heavy one",
  body: "You don't have to carry it alone. If you're not safe right now, talk to someone tonight.",
  help: "Need help now?",
  question:
    "Want to mark it sensitive? People can only send support reactions, it stays out of Hot, and it can't be reposted.",
  confirm: "Mark sensitive and post",
  postAsIs: "Post as is",
  cancel: "Keep writing",
} as const;

/** The composers' switch, directly under Content warning (F.33). */
export const SENSITIVE_SWITCH = {
  label: "Sensitive",
  description: "Support reactions only, kept out of Hot, and no reposts or quotes.",
} as const;

/**
 * Must the writer say whether this is sensitive before it goes up? Only
 * when it's going live (not a draft; scheduling counts), its text has
 * crisis wording, it isn't (or doesn't stay) marked sensitive, and the
 * writer hasn't confirmed posting it as is. An edit to a post that was already up asks again only when
 * its words change.
 */
export function needsSensitiveAnswer(save: {
  isDraft: boolean;
  crisisWording: boolean;
  /** As sent: undefined when the request didn't say. */
  isSensitive: boolean | undefined;
  /** The writer saw the question and chose to post as is (F.33). */
  sensitiveConfirmed?: boolean;
  /** Edits: the post is already marked sensitive. */
  wasSensitive?: boolean;
  /** Edits: the post was already published or scheduled (not a draft). */
  wasPublished?: boolean;
  /** Edits: the title or text changed. */
  textChanged?: boolean;
}): boolean {
  if (save.isDraft || !save.crisisWording) return false;
  if (save.isSensitive === true || save.sensitiveConfirmed) return false;
  // Left out on an edit: it keeps being sensitive.
  if (save.isSensitive === undefined && save.wasSensitive) return false;
  return !save.wasPublished || !!save.textChanged;
}

/** The error code when the quoted post can't be quoted any more. */
export const QUOTE_UNAVAILABLE_CODE = "quote_unavailable";

/** The server's message, and the question the composer asks with it. */
export const QUOTE_GONE_PROMPT = {
  error: "The post you're quoting isn't available any more.",
  title: "The post you're quoting isn't available any more",
  body: "It may have been deleted, or its author turned off quotes. You can post without it.",
  confirm: "Post without the quote",
  cancel: "Cancel",
} as const;

/**
 * Saving a post that quotes another: does the original need checking
 * again? Yes when a draft is published (or scheduled) with its quote kept:
 * the original may have gone or stopped allowing quotes since the draft
 * was saved. Edits to a live post and saves that stay drafts don't.
 */
export function quoteNeedsRecheck(opts: {
  quoteOf: string | null | undefined;
  wasDraft: boolean;
  staysDraft: boolean;
  dropQuote?: boolean;
}): boolean {
  return !!opts.quoteOf && !opts.dropQuote && opts.wasDraft && !opts.staysDraft;
}

/**
 * A new chapter's "Allow reposts" when the request leaves it out: the
 * previous chapter's setting, so a story that was kept from reposts stays
 * that way. The first chapter starts on (as any post does).
 */
export function chapterAllowReposts(sent: boolean | undefined, previous: boolean | null | undefined): boolean {
  if (typeof sent === "boolean") return sent;
  if (typeof previous === "boolean") return previous;
  return true;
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
 * post), "Archived · community deleted" (its writer only). null for public
 * posts, which show nothing.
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
    case ARCHIVED_VISIBILITY:
      return ARCHIVED_LABEL;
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
      return "Link only: anyone signed in with the link can see this";
    case "members":
      return "Only members can see this";
    case ARCHIVED_VISIBILITY:
      return ARCHIVED_DESCRIPTION;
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
  /** Sensitive posts can't be reposted or quoted (F.32); no repost button (F.33). */
  isSensitive?: boolean;
}): boolean {
  return (
    (post.visibility ?? "public") === "public" &&
    !post.isAnonymous &&
    post.allowReposts !== false &&
    !post.isSensitive
  );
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
  anonymousUnavailable: "Anonymous posts are Public or Link only. You'll pick one.",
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
  nsfw: "Hidden unless readers choose to see NSFW posts",
} as const;
