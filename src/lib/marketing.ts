/**
 * Which pages are public marketing pages (indexed, in the sitemap) and which
 * pages bring their own header. Everything people write sits behind an
 * account, so nothing else is indexed. Import-free for `node --test`.
 */

/** The only pages search engines may index (src/app/sitemap.ts, robots.ts). */
export const MARKETING_PATHS = [
  "/",
  "/info",
  "/support",
  "/terms-of-service",
  "/privacy-policy",
] as const;

/** robots.txt: allow exactly the marketing pages, disallow the rest. */
export function robotsAllowList(): string[] {
  // "/$" is the home page alone; the others are prefixes.
  return MARKETING_PATHS.map((p) => (p === "/" ? "/$" : p));
}

function matches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Pages with their own header (the landing page, sign-in, setup and the
 * system pages): the app TopBar steps aside.
 */
export const OWN_HEADER_PATHS = [
  "/auth",
  "/profile/setup",
  "/locked",
  "/unavailable",
  "/age-restricted",
  "/error",
] as const;

export function hidesTopBar(path: string | null | undefined): boolean {
  if (!path) return false;
  if (path === "/") return true;
  return OWN_HEADER_PATHS.some((p) => matches(path, p));
}
