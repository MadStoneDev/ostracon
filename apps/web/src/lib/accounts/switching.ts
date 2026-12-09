/**
 * Client-side rules for multiple accounts. Import-free for `node --test`.
 */

/** Where the app lands after switching: the home feed, never the old account's page. */
export const AFTER_SWITCH_PATH = "/explore";

/** Sign in with "add another account" (SignIn in add mode). */
export const ADD_ACCOUNT_PATH = "/auth?add=1";

/** Tabs of this browser tell each other which account is active. */
export const ACCOUNT_CHANNEL = "ostracon-account";

export type AccountAnnouncement = { type: "active"; id: string | null };

export function isAnnouncement(value: unknown): value is AccountAnnouncement {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return v.type === "active" && (v.id === null || typeof v.id === "string");
}

/**
 * Another tab announced the active account: reload this one if it shows a
 * different account (cookies are shared, so this tab would otherwise post as
 * someone other than the account on its screen).
 */
export function shouldReloadFor(shownId: string | null, announced: AccountAnnouncement): boolean {
  return (shownId ?? null) !== (announced.id ?? null);
}

/** "Sign out of @handle" (or plain "Sign out" with one account). */
export function signOutLabel(username: string | null | undefined, multiple: boolean): string {
  return multiple && username ? `Sign out of @${username}` : "Sign out";
}

/** The switcher's unread badge text: hidden at 0, "99+" past 99. */
export function unreadBadge(count: number | null | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

/** Is `?add=1` (or `add=true`) set on the sign-in page? */
export function isAddMode(value: string | string[] | undefined): boolean {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "1" || v === "true";
}

/**
 * A full page load, on purpose: after a sign-in, switch or sign-out nothing
 * from the previous account (React state, caches, realtime channels) may
 * survive, which client-side navigation would keep.
 */
export function loadFresh(path: string): void {
  window.location.assign(path);
}
