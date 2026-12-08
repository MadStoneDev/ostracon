/**
 * The app's PIN lock: a 4–6 digit PIN per account, kept on this device only
 * (a salted SHA-256 in SecureStore). Pure rules, for `node --test`.
 */

export const PIN_MIN = 4;
export const PIN_MAX = 6;
export const MAX_PIN_ATTEMPTS = 5;
/** Locked out after MAX_PIN_ATTEMPTS wrong tries, doubling each round. */
export const PIN_LOCKOUT_MS = 60_000;
/** Back from the background after this long: ask for the PIN again. */
export const PIN_GRACE_MS = 30_000;

export function pinError(pin: string): string | null {
  if (!/^\d+$/.test(pin)) return "Use numbers only.";
  if (pin.length < PIN_MIN || pin.length > PIN_MAX) return `Use ${PIN_MIN} to ${PIN_MAX} digits.`;
  if (/^(\d)\1+$/.test(pin)) return "Pick something harder to guess than one digit repeated.";
  if ("0123456789".includes(pin) || "9876543210".includes(pin)) return "Pick something harder to guess than a run of digits.";
  return null;
}

export type PinAttempts = { failures: number; lockedUntil: number };

export const NO_ATTEMPTS: PinAttempts = { failures: 0, lockedUntil: 0 };

/** After a wrong PIN. */
export function failedAttempt(state: PinAttempts, now: number): PinAttempts {
  const failures = state.failures + 1;
  if (failures % MAX_PIN_ATTEMPTS === 0) {
    const round = failures / MAX_PIN_ATTEMPTS;
    return { failures, lockedUntil: now + PIN_LOCKOUT_MS * 2 ** (round - 1) };
  }
  return { failures, lockedUntil: state.lockedUntil };
}

export function lockoutRemaining(state: PinAttempts, now: number): number {
  return Math.max(0, state.lockedUntil - now);
}

export function attemptsLeft(state: PinAttempts): number {
  return MAX_PIN_ATTEMPTS - (state.failures % MAX_PIN_ATTEMPTS);
}

/** Should the app lock on coming back to the front? */
export function shouldLockOnResume(backgroundedAt: number | null, now: number, graceMs = PIN_GRACE_MS): boolean {
  if (backgroundedAt === null) return false;
  return now - backgroundedAt >= graceMs;
}

export function pinRecord(salt: string, hash: string): string {
  return `v1:${salt}:${hash}`;
}

export function parsePinRecord(raw: string | null): { salt: string; hash: string } | null {
  if (!raw) return null;
  const [v, salt, hash] = raw.split(":");
  if (v !== "v1" || !salt || !hash) return null;
  return { salt, hash };
}
