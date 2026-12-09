// Copied from the web app (apps/web/src/lib/account-access.ts). Keep in step with it.
/**
 * Where a signed-in user with a restricted account may go. Used by
 * src/proxy.ts for protected routes. Import-free for `node --test`.
 *
 * Suspended and banned users can still reach /appeal (to appeal a decision)
 * and sign out; /support is a public route, so it is always open. Everything
 * else that is protected sends them to /error with the reason, which links to
 * those. Deactivated accounts are unchanged.
 */

export type AccountStatus = "active" | "suspended" | "banned" | "deactivated";

/** Protected paths a suspended or banned user may still open. */
export const RESTRICTED_ACCOUNT_PATHS = ["/appeal"] as const;

export function isRestrictedStatus(status: string | null | undefined): boolean {
  return status === "suspended" || status === "banned";
}

/** Restricted now: as isRestrictedStatus, but an ended timed suspension isn't. */
export function isCurrentlyRestricted(
  status: string | null | undefined,
  suspendedUntil?: string | null,
  now: Date = new Date(),
): boolean {
  if (!isRestrictedStatus(status)) return false;
  if (status === "suspended" && suspendedUntil) {
    const end = new Date(suspendedUntil);
    if (!Number.isNaN(end.getTime()) && end <= now) return false;
  }
  return true;
}

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * null: carry on. Otherwise the path (with query) to redirect to.
 */
export function restrictedAccountRedirect(
  status: string | null | undefined,
  path: string,
  /** A timed suspension's end (profiles.suspended_until, migration 006). */
  suspendedUntil?: string | null,
  now: Date = new Date(),
): string | null {
  if (status === "deactivated") return "/error?reason=deactivated";
  // A timed suspension that has ended no longer restricts (the
  // lift-suspensions cron sets the account back to active soon after).
  if (!isCurrentlyRestricted(status, suspendedUntil, now)) return null;
  if (RESTRICTED_ACCOUNT_PATHS.some((prefix) => matchesPrefix(path, prefix))) {
    return null;
  }
  return `/error?reason=${status}`;
}
