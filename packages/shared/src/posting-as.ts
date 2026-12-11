/**
 * Wording for "who am I posting as" (DESIGN.md). Import-free for
 * `node --test`; safe in the browser.
 */

/**
 * The Post button's accessible name: "Post as @handle" or "Post
 * anonymously". `verb` covers "Schedule" and "Save".
 */
export function postAsLabel(
  username: string | null | undefined,
  anonymous: boolean,
  verb = "Post",
): string {
  if (anonymous) return `${verb} anonymously`;
  return username ? `${verb} as @${username}` : verb;
}

/** The reply box: "Reply as @handle" ("Anonymous · author" on your own anonymous post). */
export function replyAsLabel(
  username: string | null | undefined,
  asAnonymousAuthor = false,
): string {
  if (asAnonymousAuthor) return "Reply as Anonymous · author";
  return username ? `Reply as @${username}` : "Reply";
}

/**
 * The composer chip's two lines (Write.dc.html): "Sal Marin" over
 * "@saltandsignal · tap to switch account", or "Anonymous" over
 * "from @saltandsignal · only you and staff know". With no display name the
 * handle is the name.
 */
export function postingAsLine(
  username: string | null | undefined,
  anonymous: boolean,
  canSwitch = false,
  displayName?: string | null,
): { name: string; detail: string } {
  const handle = username ? `@${username}` : null;
  if (anonymous) {
    return { name: "Anonymous", detail: handle ? `from ${handle} · only you and staff know` : "only you and staff know" };
  }
  const shown = displayName?.trim();
  if (shown && handle) {
    return { name: shown, detail: canSwitch ? `${handle} · tap to switch account` : handle };
  }
  return { name: handle ?? "you", detail: canSwitch ? "tap to switch account" : "posting under your name" };
}

/** The message box's placeholder: "Message as @handle". */
export function messageAsLabel(username: string | null | undefined): string {
  return username ? `Message as @${username}` : "Message";
}
