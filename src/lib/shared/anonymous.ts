// Copied from the web app (ostracon/src/lib/anonymous.ts). Keep in step with it.
/**
 * Anonymous posts (migration 007). A live anonymous post belongs to this
 * placeholder account, so every read shows "Anonymous"; the real author is
 * in fragment_authors, readable only by that author (and /admin through the
 * service role). Import-free for `node --test`; safe in the browser.
 */
export const ANONYMOUS_USER_ID = "00000000-0000-4000-a000-00000000a404";

/** What readers see instead of a username. */
export const ANONYMOUS_LABEL = "Anonymous";

export function isAnonymousAuthor(userId: string | null | undefined): boolean {
  return userId === ANONYMOUS_USER_ID;
}

/**
 * A comment the author of an anonymous post left on it (migration 008): it
 * belongs to the placeholder too, so it reads as this. Comments elsewhere
 * keep their author.
 */
export const ANONYMOUS_AUTHOR_LABEL = "Anonymous · author";

/** What to show for a comment's author (null: use their username). */
export function anonymousCommentLabel(userId: string | null | undefined): string | null {
  return isAnonymousAuthor(userId) ? ANONYMOUS_AUTHOR_LABEL : null;
}
