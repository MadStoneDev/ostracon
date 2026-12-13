/** Minimum age to use Ostracon at all (also enforced in the database). */
export const MIN_AGE = 21;

/** Minimum age to view adult (NSFW) posts. */
export const NSFW_MIN_AGE = MIN_AGE;

export function calculateAge(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age;
}

export function isAgeVerifiedAdult(dob: string | null | undefined): boolean {
  const age = calculateAge(dob);
  return age !== null && age >= NSFW_MIN_AGE;
}

/**
 * Date of birth in Settings (web and app, F.27): set once if it's missing,
 * never changed after that (the database refuses: migration 018's
 * guard_profile_private), and only for adults.
 */
export const DATE_OF_BIRTH_COPY = {
  label: "Date of birth",
  setHint: "You can only set this once. It's needed before you can choose to see NSFW posts.",
  lockedHint: "To change it, contact support.",
  save: "Save date of birth",
  saved: "Date of birth saved",
  alreadySet: "Your date of birth is already set. To change it, contact support.",
  invalid: "Enter a real date: day, month and year.",
  tooYoung: `That date of birth wasn't accepted: Ostracon is for adults ${MIN_AGE} and over.`,
} as const;

/** A YYYY-MM-DD date of birth that's a real, past date and old enough, or why not. */
export function checkDateOfBirth(
  value: unknown,
  now: Date = new Date(),
): { ok: true; value: string } | { ok: false; error: string; tooYoung?: boolean } {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { ok: false, error: DATE_OF_BIRTH_COPY.invalid };
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 1900 || date.getTime() > now.getTime()) {
    return { ok: false, error: DATE_OF_BIRTH_COPY.invalid };
  }
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age -= 1;
  if (age < MIN_AGE) return { ok: false, error: DATE_OF_BIRTH_COPY.tooYoung, tooYoung: true };
  return { ok: true, value };
}
