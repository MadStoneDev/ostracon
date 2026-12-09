// Copied from the web app (ostracon/src/lib/display-name.ts). Keep in step with it.
/**
 * Display names (migration 011): optional, at most 40 characters, shown as
 * "Name · @handle" (just "@handle" without one). The anonymous placeholder
 * never has one, so anonymous posts never show a name. Import-free for
 * `node --test`; safe in the browser.
 */

export const MAX_DISPLAY_NAME_LENGTH = 40;

const chars = (s: string) => [...s].length;

/**
 * Tidy a typed display name: one line, single spaces, trimmed. Empty means
 * "no display name" (null). Doesn't run the text moderation; the server does.
 */
export function checkDisplayName(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "Display name must be text" };
  // Control characters (newlines, tabs) become spaces; runs of spaces collapse.
  const value = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!value) return { ok: true, value: null };
  if (chars(value) > MAX_DISPLAY_NAME_LENGTH) {
    return { ok: false, error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer` };
  }
  if (/<[^>]*>/.test(value)) return { ok: false, error: "Display name can't contain HTML" };
  return { ok: true, value };
}

/** "Name · @handle", or "@handle" when there's no display name. */
export function nameAndHandle(displayName: string | null | undefined, username: string): string {
  const name = displayName?.trim();
  return name ? `${name} · @${username}` : `@${username}`;
}
