/**
 * NSFW in the native apps (WEB-CHANGES #14), set by APP_NSFW:
 *
 * - "follow_web" (the default, also when unset): the apps show NSFW only to
 *   accounts that opted in on the website, as the web does.
 * - "off": no NSFW posts, stories or communities in any app request (feeds,
 *   posts, profiles, stories, communities, search, notifications), whatever
 *   the account's setting. The web is unaffected.
 *
 * Any other value counts as "off" (logged), so a typo can't show more than
 * intended. Import-free for `node --test`.
 */
export type AppNsfwMode = "follow_web" | "off";

export function appNsfwMode(value: string | null | undefined = process.env.APP_NSFW): AppNsfwMode {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "" || v === "follow_web") return "follow_web";
  if (v !== "off") console.warn(`[app-nsfw] APP_NSFW="${value}" isn't follow_web or off: treating it as off`);
  return "off";
}

/** Should this request leave NSFW out whatever the account's opt-in? */
export function hidesNsfw(isApp: boolean, mode: AppNsfwMode = appNsfwMode()): boolean {
  return isApp && mode === "off";
}

/** The `session_id` claim of a (checked) Supabase access token, or null. */
export function tokenSessionId(accessToken: string | null | undefined): string | null {
  if (typeof accessToken !== "string") return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as { session_id?: unknown };
    const id = payload.session_id;
    return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ? id.toLowerCase()
      : null;
  } catch {
    return null;
  }
}
