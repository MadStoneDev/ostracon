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
