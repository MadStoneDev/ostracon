/**
 * Username rules shared by the web (profile setup, /api/check-username,
 * apps/web/src/utils/validation.ts) and the app (apps/mobile/src/lib/gate.ts).
 * The server checks again on setup. Import-free for `node --test`.
 */

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;

/** The characters a username may use (length aside). */
export const USERNAME_CHARACTERS = /^[a-zA-Z0-9_]+$/;

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;

/** Names that can't be used as usernames or community names (any case). */
export const RESERVED_NAMES: readonly string[] = [
  "admin",
  "anonymous",
  "api",
  "app",
  "auth",
  "blog",
  "connect",
  "create",
  "delete",
  "drafts",
  "edit",
  "explore",
  "help",
  "home",
  "messages",
  "new",
  "notifications",
  "post",
  "profile",
  "search",
  "settings",
  "support",
  "system",
  "user",
  "users",
];

export function isReservedName(name: string): boolean {
  return RESERVED_NAMES.includes(name.toLowerCase());
}

export type UsernameState = "empty" | "invalid" | "checking" | "available" | "taken" | "reserved" | "error";

/** A username with a character other than letters, numbers or underscores. */
export const USERNAME_CHARACTERS_PROBLEM = "Letters, numbers and underscores only.";

/** The hint under every username field (setup, support form, admin). */
export const USERNAME_HINT = "Letters, numbers and underscores. This is how people find and mention you.";

/** What's wrong with a username's form, or null when it can be checked. */
export function usernameFormatProblem(name: string): string | null {
  if (!name) return null;
  if (name.length < USERNAME_MIN_LENGTH) return "At least 3 characters.";
  if (name.length > USERNAME_MAX_LENGTH) return "30 characters at most.";
  if (!USERNAME_CHARACTERS.test(name)) return USERNAME_CHARACTERS_PROBLEM;
  return null;
}

/** The line under the username field. */
export function usernameMessage(state: UsernameState, name: string): string {
  switch (state) {
    case "empty":
      return USERNAME_HINT;
    case "invalid":
      return usernameFormatProblem(name) ?? USERNAME_CHARACTERS_PROBLEM;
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
 * The error for a username that can't be used as typed, in the same words
 * as the hint (web setup and its API, the app's setup), or null.
 */
export function usernameError(name: string): string | null {
  if (!name) return "Pick a username.";
  const problem = usernameFormatProblem(name);
  if (problem) return problem;
  if (isReservedName(name)) return usernameMessage("reserved", name);
  return null;
}

/**
 * A LIKE pattern that matches the text exactly, case aside: "_" and "%" are
 * wildcards otherwise, and usernames may contain "_".
 */
export function likeExactly(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
