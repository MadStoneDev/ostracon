// Copied from the web app (apps/web/src/lib/legal.ts). Keep in step with it.
/**
 * Versions of the Terms of Service and Privacy Policy. Bump a version (to the
 * date of the change, YYYY-MM-DD) when the document changes materially:
 * everyone who hasn't accepted the new version is asked to on their next
 * visit (src/proxy.ts sends them to /accept-terms). Acceptances are stored in
 * terms_acceptances (migration 004). Fixing a typo doesn't need a new version.
 */
export const TERMS_VERSION = "2026-12-08";
export const PRIVACY_VERSION = "2026-12-08";

/** Shown as "Last updated" on each page. */
export const TERMS_LAST_UPDATED = "8 December 2026";
export const PRIVACY_LAST_UPDATED = "8 December 2026";

export const SUPPORT_EMAIL = "support@ostracon.app";

/**
 * A safe in-app path to return to after accepting the terms, or /explore.
 * Only same-site absolute paths: no "//host", no backslashes, no schemes.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 512) {
    return "/explore";
  }
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return "/explore";
  }
  if (/[\u0000-\u001f]/.test(next)) return "/explore";
  if (next === "/accept-terms" || next.startsWith("/accept-terms?")) {
    return "/explore";
  }
  return next;
}
