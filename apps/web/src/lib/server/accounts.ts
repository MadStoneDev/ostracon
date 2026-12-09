import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient, type Session } from "@supabase/supabase-js";

import { createClient as createCookieClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  DEVICE_COOKIE,
  EMPTY_VAULT,
  LONG_COOKIE_SECONDS,
  VAULT_COOKIE,
  canSignIn,
  deriveKey,
  deviceHash,
  isDeviceId,
  newDeviceId,
  nextAccount,
  openVault,
  sealVault,
  stashAccount,
  withoutAccount,
  type Vault,
} from "@/lib/accounts/vault";
import { countUnreadConversations, switcherUnread } from "@ostracon/shared/unread-counts";

/**
 * Multiple accounts and device linking, on the server (see
 * src/lib/accounts/vault.ts for the vault itself and docs/api.md "Multiple
 * accounts" for the behaviour the native apps mirror).
 *
 * - The active account is the normal Supabase session cookie.
 * - The others sit in the sealed, httpOnly vault cookie as refresh tokens.
 *   Before a token goes in, it is refreshed on the server with a client that
 *   keeps nothing, so the stored token is one the browser has never seen.
 * - Switching trades the stored token for a session and sets it as the
 *   cookie session; the account stepping aside goes into the vault.
 * - Every sign-in and switch records the browser's device id (a random value
 *   in an httpOnly cookie) as a keyed hash in account_devices (migration 012).
 *
 * Server only: actions, route handlers and the proxy.
 */

const isProduction = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax" as const,
  path: "/",
  maxAge: LONG_COOKIE_SECONDS,
};

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

let warnedNoSecret = false;

/**
 * ACCOUNT_VAULT_SECRET (at least 32 characters). Outside production the
 * service role key stands in so local development needs no new setting. In
 * production without it, multiple accounts and device linking are off (a
 * sign-in then replaces the current account, as before).
 */
function vaultSecret(): string | null {
  const secret = process.env.ACCOUNT_VAULT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (!isProduction) {
    return process.env.SUPABASE_SERVICE_ROLE_KEY || "ostracon-local-development-vault-secret";
  }
  if (!warnedNoSecret) {
    warnedNoSecret = true;
    console.error("[accounts] ACCOUNT_VAULT_SECRET is missing or short: multiple accounts are off");
  }
  return null;
}

const keyCache = new Map<string, Promise<Uint8Array>>();

async function keyFor(purpose: "vault" | "device"): Promise<Uint8Array | null> {
  const secret = vaultSecret();
  if (!secret) return null;
  const cacheKey = `${purpose}:${secret.length}:${secret.slice(0, 4)}`;
  let key = keyCache.get(cacheKey);
  if (!key) {
    key = deriveKey(secret, purpose);
    keyCache.set(cacheKey, key);
  }
  return key;
}

/** True when this deployment can keep more than one account per browser. */
export function multiAccountEnabled(): boolean {
  return vaultSecret() !== null;
}

// ---------------------------------------------------------------------------
// The vault cookie
// ---------------------------------------------------------------------------

type CookieStore = Awaited<ReturnType<typeof cookies>>;

export async function readVault(store?: CookieStore): Promise<Vault> {
  const key = await keyFor("vault");
  if (!key) return EMPTY_VAULT;
  const jar = store ?? (await cookies());
  return openVault(jar.get(VAULT_COOKIE)?.value, key);
}

/** Only in server actions and route handlers (Server Components can't set cookies). */
async function writeVault(vault: Vault, store?: CookieStore): Promise<void> {
  const jar = store ?? (await cookies());
  const key = await keyFor("vault");
  if (!key || vault.accounts.length === 0) {
    jar.delete(VAULT_COOKIE);
    return;
  }
  jar.set(VAULT_COOKIE, await sealVault(vault, key), cookieOptions);
}

// ---------------------------------------------------------------------------
// Device linking (moderation only)
// ---------------------------------------------------------------------------

/** The browser's device id, created if missing (actions and route handlers). */
async function ensureDeviceId(store: CookieStore): Promise<string> {
  const existing = store.get(DEVICE_COOKIE)?.value;
  if (isDeviceId(existing)) return existing;
  const id = newDeviceId();
  store.set(DEVICE_COOKIE, id, cookieOptions);
  return id;
}

/** Records that this account was seen on this device. Never throws. */
export async function recordDevice(userId: string, deviceId: string): Promise<void> {
  try {
    const key = await keyFor("device");
    if (!key || !isDeviceId(deviceId)) return;
    const { error } = await createAdminClient().rpc("record_account_device", {
      p_device_hash: await deviceHash(deviceId, key),
      p_user_id: userId,
    });
    if (error) console.error("[accounts] device record failed:", error.message);
  } catch (error) {
    console.error("[accounts] device record failed:", error);
  }
}

/**
 * The proxy's daily visit record: reads (or sets) the device cookie on the
 * request/response pair. Never throws.
 */
export async function recordDeviceFromProxy(
  request: NextRequest,
  response: NextResponse,
  userId: string,
): Promise<void> {
  let deviceId = request.cookies.get(DEVICE_COOKIE)?.value;
  if (!isDeviceId(deviceId)) {
    deviceId = newDeviceId();
    response.cookies.set(DEVICE_COOKIE, deviceId, cookieOptions);
  }
  await recordDevice(userId, deviceId);
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

/** A Supabase client that keeps no session and touches no cookies. */
export function statelessAuthClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

/** A new session from a refresh token (the old token is used up), or null. */
async function refreshed(refreshToken: string): Promise<Session | null> {
  try {
    const { data, error } = await statelessAuthClient().auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) return null;
    return data.session;
  } catch {
    return null;
  }
}

/** Removes the Supabase session cookies (all chunks), whatever state they're in. */
function clearSessionCookies(store: CookieStore) {
  for (const c of store.getAll()) {
    if (c.name.startsWith("sb-") && c.name.includes("-auth-token")) store.delete(c.name);
  }
}

export type ActivateResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "too_many" | "failed" };

/**
 * Make `session` the active account on this browser. With `keepCurrent`, the
 * account signed in now (if it's a different one) stays signed in, in the
 * vault; otherwise it is simply replaced. Refuses a sixth account.
 */
export async function activateSession(
  session: Session,
  { keepCurrent }: { keepCurrent: boolean },
): Promise<ActivateResult> {
  const store = await cookies();
  const supabase = await createCookieClient();
  const incomingId = session.user.id;

  let vault = await readVault(store);
  const {
    data: { session: current },
  } = await supabase.auth.getSession();
  const currentId = current?.user?.id ?? null;
  const enabled = multiAccountEnabled();

  if (enabled && keepCurrent && !canSignIn(vault, currentId, incomingId)) {
    return { ok: false, reason: "too_many" };
  }

  // The account stepping aside: refresh its token here, so the one we keep
  // has never been in the browser, then keep it.
  let stepAside: Session | null = null;
  if (enabled && keepCurrent && current && currentId && currentId !== incomingId) {
    stepAside = await refreshed(current.refresh_token);
    if (stepAside) vault = stashAccount(vault, { id: currentId, rt: stepAside.refresh_token }, incomingId);
  }
  vault = withoutAccount(vault, incomingId);

  const { error } = await supabase.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  if (error) {
    console.error("[accounts] could not set the session:", error.message);
    // Put the previous account back rather than leave nobody signed in.
    if (stepAside) {
      await supabase.auth.setSession({
        access_token: stepAside.access_token,
        refresh_token: stepAside.refresh_token,
      });
    }
    return { ok: false, reason: "failed" };
  }

  await writeVault(vault, store);
  await recordDevice(incomingId, await ensureDeviceId(store));
  return { ok: true, userId: incomingId };
}

/**
 * The sign-in routes' last step: keep whoever was signed in (multiple
 * accounts) and make the new session active.
 */
export async function completeSignIn(session: Session): Promise<ActivateResult> {
  return activateSession(session, { keepCurrent: true });
}

/**
 * For sign-ins that set the cookie session themselves (the PKCE code
 * exchange): keep the account that was signed in before, if it's another
 * one and there is room. `previous` is the session read before the exchange.
 */
export async function keepPreviousAccount(previous: Session | null, activeId: string): Promise<void> {
  if (!multiAccountEnabled() || !previous?.user?.id || previous.user.id === activeId) return;
  const store = await cookies();
  let vault = await readVault(store);
  if (!canSignIn(vault, activeId, previous.user.id)) return;
  const kept = await refreshed(previous.refresh_token);
  if (kept) vault = stashAccount(vault, { id: previous.user.id, rt: kept.refresh_token }, activeId);
  await writeVault(withoutAccount(vault, activeId), store);
  await recordDevice(activeId, await ensureDeviceId(store));
}

export type SwitchResult = { ok: true } | { ok: false; error: string; signedOut?: boolean };

/** Switch to an account kept on this browser. */
export async function switchToAccount(userId: string): Promise<SwitchResult> {
  const store = await cookies();
  const vault = await readVault(store);
  const entry = vault.accounts.find((a) => a.id === userId);
  if (!entry) return { ok: false, error: "That account isn't signed in on this browser any more." };

  const session = await refreshed(entry.rt);
  if (!session || session.user.id !== userId) {
    // Signed out elsewhere, or the token expired: forget it.
    await writeVault(withoutAccount(vault, userId), store);
    return {
      ok: false,
      signedOut: true,
      error: "That account was signed out. Sign in to it again to add it back.",
    };
  }
  const result = await activateSession(session, { keepCurrent: true });
  if (!result.ok) return { ok: false, error: "We couldn't switch accounts. Please try again." };
  return { ok: true };
}

/**
 * "Sign out of @handle": signs out the active account only (this browser's
 * session), then makes the most recently used kept account active.
 * Returns whether another account took over.
 *
 * With `everywhere` ("Sign out everywhere"), every session of the active
 * account is revoked, on every device, and its push tokens are removed;
 * other accounts on this browser are not touched.
 */
export async function signOutActiveAccount(
  { everywhere = false, pushToken }: { everywhere?: boolean; pushToken?: string | null } = {},
): Promise<{ next: boolean; ok: boolean }> {
  const store = await cookies();
  const supabase = await createCookieClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (everywhere) {
    if (!user) return { next: false, ok: false };
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) {
      console.error("[accounts] sign out everywhere:", error.message);
      return { next: false, ok: false };
    }
    const { error: pushError } = await createAdminClient().from("push_tokens").delete().eq("user_id", user.id);
    if (pushError) console.error("[accounts] sign out everywhere, push tokens:", pushError.message);
  } else {
    if (user) await forgetBrowserPush([user.id], pushToken);
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) console.error("[accounts] sign out:", error.message);
  }
  clearSessionCookies(store);

  let vault = await readVault(store);
  for (let entry = nextAccount(vault); entry; entry = nextAccount(vault)) {
    vault = withoutAccount(vault, entry.id);
    const session = await refreshed(entry.rt);
    if (!session) continue;
    const { error: setError } = await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    if (setError) continue;
    await writeVault(vault, store);
    await recordDevice(session.user.id, await ensureDeviceId(store));
    return { next: true, ok: true };
  }
  await writeVault(EMPTY_VAULT, store);
  return { next: false, ok: true };
}

/** Signs out of every account on this browser (each session is revoked). */
export async function signOutAllAccounts(pushToken?: string | null): Promise<void> {
  const store = await cookies();
  const vault = await readVault(store);
  const supabase = await createCookieClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await forgetBrowserPush([...vault.accounts.map((a) => a.id), ...(user ? [user.id] : [])], pushToken);
  await Promise.all(
    vault.accounts.map(async (entry) => {
      const session = await refreshed(entry.rt);
      if (session) await statelessAuthClient().auth.admin.signOut(session.access_token, "local");
    }),
  );
  await supabase.auth.signOut({ scope: "local" });
  clearSessionCookies(store);
  await writeVault(EMPTY_VAULT, store);
}

/**
 * Stop pushes to accounts leaving this browser: their rows for this browser's
 * push subscription (`token`, when the browser has one). Never throws.
 */
export async function forgetBrowserPush(userIds: string[], token: string | null | undefined): Promise<void> {
  if (!token || typeof token !== "string" || token.length > 4096 || userIds.length === 0) return;
  try {
    const { error } = await createAdminClient()
      .from("push_tokens")
      .delete()
      .in("user_id", userIds)
      .eq("token", token);
    if (error) console.error("[accounts] forget push token:", error.message);
  } catch (error) {
    console.error("[accounts] forget push token:", error);
  }
}

/** Which accounts get pushes through `token`: this one, and any other. */
export async function pushTokenUse(userId: string, token: string): Promise<{ mine: boolean; shared: boolean }> {
  if (!token || token.length > 4096) return { mine: false, shared: false };
  const { data, error } = await createAdminClient().from("push_tokens").select("user_id").eq("token", token);
  if (error) {
    console.error("[accounts] push token use:", error.message);
    return { mine: false, shared: false };
  }
  const ids = (data ?? []).map((r) => r.user_id as string);
  return { mine: ids.includes(userId), shared: ids.some((id) => id !== userId) };
}

// ---------------------------------------------------------------------------
// What the switcher shows
// ---------------------------------------------------------------------------

export type KeptAccount = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** False until the account has finished profile setup. */
  ready: boolean;
};

/** The other accounts signed in on this browser, most recently used first. */
export async function keptAccounts(activeId: string | null): Promise<KeptAccount[]> {
  const vault = await readVault();
  const ids = vault.accounts.map((a) => a.id).filter((id) => id !== activeId);
  if (ids.length === 0) return [];
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", ids);
  if (error) {
    console.error("[accounts] kept accounts:", error.message);
    return [];
  }
  const byId = new Map((data ?? []).map((p) => [p.id as string, p]));
  return ids.map((id) => {
    const p = byId.get(id);
    return {
      id,
      username: (p?.username as string | null) || "new account",
      displayName: (p?.display_name as string | null) ?? null,
      avatarUrl: (p?.avatar_url as string | null) ?? null,
      ready: !!p?.username,
    };
  });
}

/**
 * Unread notifications plus unread conversations for each kept account (not
 * the active one). Only accounts in this browser's vault can be asked about.
 */
export async function keptAccountsUnread(activeId: string | null): Promise<Record<string, number>> {
  const vault = await readVault();
  const ids = vault.accounts.map((a) => a.id).filter((id) => id !== activeId);
  if (ids.length === 0) return {};
  const admin = createAdminClient();
  const pairs = await Promise.all(
    ids.map(async (id) => {
      const [notifications, conversations] = await Promise.all([
        admin.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", id).eq("read", false),
        admin
          .from("conversation_participants")
          .select("last_read_at, conversations:conversation_id(last_message_at)")
          .eq("user_id", id),
      ]);
      return [
        id,
        switcherUnread({
          notifications: notifications.count ?? 0,
          messages: countUnreadConversations(conversations.data),
        }),
      ] as const;
    }),
  );
  return Object.fromEntries(pairs);
}
