/**
 * Username checks shared by profile setup and the availability check
 * (/api/check-username). Import-free for `node --test`.
 */

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;

export type UsernameState = "empty" | "invalid" | "checking" | "available" | "taken" | "reserved" | "error";

/** What's wrong with a username's form, or null when it can be checked. */
export function usernameFormatProblem(name: string): string | null {
  if (!name) return null;
  if (name.length < 3) return "At least 3 characters.";
  if (name.length > 30) return "30 characters at most.";
  if (!/^[a-zA-Z0-9_]+$/.test(name)) return "Letters, numbers and underscores only.";
  return null;
}

/** The line under the username field. */
export function usernameMessage(state: UsernameState, name: string): string {
  switch (state) {
    case "empty":
      return "Letters, numbers and underscores. This is how people find and mention you.";
    case "invalid":
      return usernameFormatProblem(name) ?? "Letters, numbers and underscores only.";
    case "checking":
      return "Checking…";
    case "available":
      return `@${name} is available.`;
    case "taken":
      return `@${name} is taken. Try another.`;
    case "reserved":
      return `@${name} isn't available. Try another.`;
    case "error":
      return "We couldn't check that name. You can still try it.";
  }
}

/**
 * A LIKE pattern that matches the text exactly, case aside: "_" and "%" are
 * wildcards otherwise, and usernames may contain "_".
 */
export function likeExactly(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
