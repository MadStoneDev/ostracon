/**
 * The install's device id for POST /api/account/device (api.md › Multiple
 * accounts): random, made once per install, kept in the Keychain/Keystore.
 * 16-128 characters of A-Z a-z 0-9 - _. Pure.
 */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function isDeviceId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(value);
}

/** 32 characters from 32 random bytes (6 bits each, so no bias). */
export function deviceIdFrom(bytes: Uint8Array): string {
  if (bytes.length < 16) throw new Error("Need at least 16 random bytes");
  let out = "";
  for (const b of bytes.slice(0, 32)) out += ALPHABET[b & 63];
  return out;
}

/** Report after a sign-in or switch, and again once a day per account (as the web does). */
export const DEVICE_REPORT_EVERY_MS = 24 * 60 * 60 * 1000;

export function shouldReport(lastAt: number | undefined, now: number, becameCurrent: boolean): boolean {
  return becameCurrent || lastAt === undefined || now - lastAt >= DEVICE_REPORT_EVERY_MS;
}
