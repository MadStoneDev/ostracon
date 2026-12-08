"use server";

import { createClient } from "@/utils/supabase/server";
import {
  keptAccountsUnread,
  pushTokenUse,
  signOutActiveAccount,
  signOutAllAccounts,
  switchToAccount,
  type SwitchResult,
} from "@/lib/server/accounts";

/**
 * Multiple accounts (src/lib/server/accounts.ts). After any of these the
 * client loads the page again from scratch, so nothing from the previous
 * account stays on screen.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function activeUserId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Switch to another account signed in on this browser. */
export async function switchAccount(userId: string): Promise<SwitchResult> {
  if (typeof userId !== "string" || !UUID_RE.test(userId)) {
    return { ok: false, error: "Unknown account." };
  }
  return switchToAccount(userId);
}

/**
 * "Sign out of @handle": only the active account. `pushToken` is this
 * browser's push subscription (src/lib/push/browser.ts), so the account
 * stops getting pushes here.
 */
export async function signOutCurrentAccount(pushToken?: string | null): Promise<{ next: boolean }> {
  const { next } = await signOutActiveAccount({ pushToken });
  return { next };
}

/**
 * Settings → Security → "Sign out everywhere": revokes every session of the
 * active account on every device (web and the apps) and removes its push
 * tokens. Other accounts on this browser stay signed in; the next one takes
 * over here.
 */
export async function signOutEverywhere(): Promise<{ ok: boolean; next: boolean }> {
  return signOutActiveAccount({ everywhere: true });
}

/** Signs out of every account on this browser. */
export async function signOutEveryAccount(pushToken?: string | null): Promise<{ ok: true }> {
  await signOutAllAccounts(pushToken);
  return { ok: true };
}

/**
 * This browser's push subscription: does the active account get pushes
 * through it, and does another account on this browser?
 */
export async function browserPushUse(pushToken: string): Promise<{ mine: boolean; shared: boolean }> {
  const userId = await activeUserId();
  if (!userId || typeof pushToken !== "string") return { mine: false, shared: false };
  return pushTokenUse(userId, pushToken);
}

/** Unread counts for the other accounts on this browser, by user id. */
export async function otherAccountsUnread(): Promise<Record<string, number>> {
  return keptAccountsUnread(await activeUserId());
}
