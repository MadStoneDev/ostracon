/**
 * Multiple accounts on one browser (DESIGN.md "Who am I posting as").
 *
 * The active account's session is the ordinary Supabase session cookie. The
 * other signed-in accounts (up to four more) are kept in the "vault": a list
 * of { user id, refresh token } sealed with AES-256-GCM under a server key and
 * stored in an httpOnly cookie, so page scripts can never read them. Switching
 * trades the stored refresh token for a fresh session (src/lib/server/accounts.ts).
 *
 * Import-free (Web Crypto only) so `node --test` can cover it; server code
 * passes the key in. Never import this into a client component: it is harmless
 * there, but the key never is.
 */

/** Signed-in accounts per browser, the active one included. */
export const MAX_ACCOUNTS = 5;

/** Cookie names. Both are httpOnly. */
export const VAULT_COOKIE = "ost_accounts";
export const DEVICE_COOKIE = "ost_device";

/** Browsers cap cookie lifetimes at 400 days. */
export const LONG_COOKIE_SECONDS = 400 * 24 * 60 * 60;

export type VaultEntry = {
  /** auth.users id. */
  id: string;
  /** The account's refresh token (single use: replaced on every switch). */
  rt: string;
  /** When it was last the active account (ms since epoch). */
  ts: number;
};

export type Vault = { v: 1; accounts: VaultEntry[] };

export const EMPTY_VAULT: Vault = { v: 1, accounts: [] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isEntry(value: unknown): value is VaultEntry {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    UUID_RE.test(e.id) &&
    typeof e.rt === "string" &&
    e.rt.length > 0 &&
    e.rt.length <= 2048 &&
    typeof e.ts === "number" &&
    Number.isFinite(e.ts)
  );
}

/** A vault from untrusted JSON: bad entries are dropped, duplicates merged. */
export function normaliseVault(value: unknown): Vault {
  if (!value || typeof value !== "object") return EMPTY_VAULT;
  const raw = (value as { accounts?: unknown }).accounts;
  if (!Array.isArray(raw)) return EMPTY_VAULT;
  const seen = new Set<string>();
  const accounts: VaultEntry[] = [];
  for (const entry of [...raw.filter(isEntry)].sort((a, b) => b.ts - a.ts)) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    accounts.push({ id: entry.id, rt: entry.rt, ts: entry.ts });
  }
  return { v: 1, accounts: accounts.slice(0, MAX_ACCOUNTS - 1) };
}

/** The vault without this account. */
export function withoutAccount(vault: Vault, id: string): Vault {
  return { v: 1, accounts: vault.accounts.filter((a) => a.id !== id) };
}

/**
 * Keep an account that is stepping aside (switched away from, or the one
 * signed in before "Add another account"). Most recent first. The account
 * becoming active is left out: its token is in use.
 */
export function stashAccount(
  vault: Vault,
  entry: { id: string; rt: string },
  activeId: string | null,
  now: number = Date.now(),
): Vault {
  const rest = vault.accounts.filter((a) => a.id !== entry.id && a.id !== activeId);
  return normaliseVault({ v: 1, accounts: [{ id: entry.id, rt: entry.rt, ts: now }, ...rest] });
}

/** Every account signed in on this browser: the vault plus the active one. */
export function signedInCount(vault: Vault, activeId: string | null): number {
  const others = vault.accounts.filter((a) => a.id !== activeId).length;
  return others + (activeId ? 1 : 0);
}

/**
 * Can `incomingId` sign in here without going over MAX_ACCOUNTS? Signing in
 * to an account that is already signed in (active or kept) is always fine.
 */
export function canSignIn(vault: Vault, activeId: string | null, incomingId: string | null): boolean {
  if (incomingId && (incomingId === activeId || vault.accounts.some((a) => a.id === incomingId))) {
    return true;
  }
  return signedInCount(vault, activeId) < MAX_ACCOUNTS;
}

/** The account to fall back to after signing out of the active one. */
export function nextAccount(vault: Vault): VaultEntry | null {
  return vault.accounts[0] ?? null;
}

// ---------------------------------------------------------------------------
// Sealing (AES-256-GCM) and device hashes (HMAC-SHA256), Web Crypto only.
// ---------------------------------------------------------------------------

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * A 32-byte key for one purpose ("vault", "device"), derived with HKDF from
 * the server secret, so one secret serves both without reusing a key.
 */
export async function deriveKey(secret: string, purpose: string): Promise<Uint8Array> {
  if (!secret) throw new Error("deriveKey: empty secret");
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("ostracon"), info: enc.encode(`ostracon:${purpose}:v1`) },
    base,
    256,
  );
  return new Uint8Array(bits);
}

/** "v1.<iv>.<ciphertext>", base64url. */
export async function sealVault(vault: Vault, key: Uint8Array): Promise<string> {
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = enc.encode(JSON.stringify(normaliseVault(vault)));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(VAULT_COOKIE) }, aes, body),
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(sealed)}`;
}

/** The vault in a cookie; empty if it is missing, tampered with or from another key. */
export async function openVault(sealed: string | null | undefined, key: Uint8Array): Promise<Vault> {
  if (!sealed) return EMPTY_VAULT;
  const parts = sealed.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return EMPTY_VAULT;
  try {
    const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64Url(parts[1]), additionalData: enc.encode(VAULT_COOKIE) },
      aes,
      fromBase64Url(parts[2]),
    );
    return normaliseVault(JSON.parse(dec.decode(plain)));
  } catch {
    return EMPTY_VAULT;
  }
}

/** A new random device id (the cookie's value; only its hash is stored). */
export function newDeviceId(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
}

/** A device id is 16–128 URL-safe characters (web cookie or native install id). */
export function isDeviceId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(value);
}

/** HMAC-SHA256 of the device id, hex: what account_devices stores. */
export async function deviceHash(deviceId: string, key: Uint8Array): Promise<string> {
  const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", hmac, enc.encode(deviceId)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}
