/**
 * Where a signed-in account belongs, as src/proxy.ts decides on the web:
 * profile setup, the 21+ age gate, account status, then the current Terms.
 * Pure, for `node --test`.
 */
import { MIN_AGE, calculateAge } from "@ostracon/shared/age";
import { isCurrentlyRestricted } from "@ostracon/shared/account-access";
import { isReservedName, USERNAME_CHARACTERS, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@ostracon/shared/usernames";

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

/**
 * Username rules (packages/shared/src/usernames.ts, as the web's
 * getUsernameError), worded for the app.
 */
export function usernameError(username: string): string | null {
  if (!username) return "Pick a username.";
  if (username.length < USERNAME_MIN_LENGTH) return "Usernames are at least 3 characters.";
  if (username.length > USERNAME_MAX_LENGTH) return "Usernames are at most 30 characters.";
  if (!USERNAME_CHARACTERS.test(username)) return "Use letters, numbers and underscores only.";
  if (isReservedName(username)) return "That username is reserved.";
  return null;
}
