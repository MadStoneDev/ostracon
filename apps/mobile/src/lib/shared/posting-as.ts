// Copied from the web app (apps/web/src/lib/posting-as.ts). Keep in step with it.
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

/** The composer chip's two lines. */
export function postingAsLine(
  username: string | null | undefined,
  anonymous: boolean,
  canSwitch = false,
): { name: string; detail: string } {
  if (anonymous) return { name: "Anonymous", detail: "only you and staff know" };
  const handle = username ? `@${username}` : "you";
  return { name: handle, detail: canSwitch ? "tap to switch account" : "posting under your name" };
}

/** The message box's placeholder: "Message as @handle". */
export function messageAsLabel(username: string | null | undefined): string {
  return username ? `Message as @${username}` : "Message";
}
