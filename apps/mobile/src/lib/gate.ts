/**
 * Where a signed-in account belongs, as src/proxy.ts decides on the web:
 * profile setup, the 21+ age gate, account status, then the current Terms.
 * Pure, for `node --test`.
 */
import { MIN_AGE, calculateAge } from "./shared/age.ts";
import { isCurrentlyRestricted } from "./shared/account-access.ts";

export type GateInput = {
  hasSession: boolean;
  /** MFA: the session is aal1 but the account needs aal2. */
  needsMfa: boolean;
  locked: boolean;
  profile: { username: string | null; account_status: string | null; suspended_until?: string | null } | null;
  dateOfBirth: string | null;
  /** null: the check failed (let them through, as the web does). */
  termsAccepted: boolean | null;
};

export type Gate =
  | "sign-in"
  | "mfa"
  | "lock"
  | "setup"
  | "age-restricted"
  | "restricted"
  | "accept-terms"
  | "app";

export function gateFor(input: GateInput, now: Date = new Date()): Gate {
  if (!input.hasSession) return "sign-in";
  if (input.needsMfa) return "mfa";
  if (input.locked) return "lock";
  if (!input.profile || !input.profile.username || !input.dateOfBirth) return "setup";
  const age = calculateAge(input.dateOfBirth);
  if (age === null || age < MIN_AGE) return "age-restricted";
  if (isCurrentlyRestricted(input.profile.account_status, input.profile.suspended_until ?? null, now)) {
    return "restricted";
  }
  if (input.termsAccepted === false) return "accept-terms";
  return "app";
}

/** Date of birth from the setup form: YYYY-MM-DD, real, in the past. */
export function parseDateOfBirth(day: string, month: string, year: string): string | null {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (date.getTime() > Date.now()) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function isOldEnough(dob: string | null): boolean {
  const age = calculateAge(dob);
  return age !== null && age >= MIN_AGE;
}

/** Username rules as the web's getUsernameError (src/utils/validation.ts). */
export function usernameError(username: string): string | null {
  if (!username) return "Pick a username.";
  if (username.length < 3) return "Usernames are at least 3 characters.";
  if (username.length > 30) return "Usernames are at most 30 characters.";
  if (!/^[a-zA-Z0-9_]+$/.test(username)) return "Use letters, numbers and underscores only.";
  if (RESERVED_NAMES.includes(username.toLowerCase())) return "That username is reserved.";
  return null;
}

/** The web's RESERVED_NAMES (src/utils/validation.ts). */
export const RESERVED_NAMES = [
  "admin", "anonymous", "api", "app", "auth", "blog", "connect", "create", "delete", "edit",
  "explore", "help", "home", "messages", "new", "notifications", "post", "profile", "search",
  "settings", "support", "system", "user", "users",
];
