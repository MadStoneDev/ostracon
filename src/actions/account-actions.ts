"use server";

import { createClient } from "@/utils/supabase/server";
import {
  keptAccountsUnread,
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

/** "Sign out of @handle": only the active account. */
export async function signOutCurrentAccount(): Promise<{ next: boolean }> {
  return signOutActiveAccount();
}

/** Signs out of every account on this browser. */
export async function signOutEveryAccount(): Promise<{ ok: true }> {
  await signOutAllAccounts();
  return { ok: true };
}

/** Unread counts for the other accounts on this browser, by user id. */
export async function otherAccountsUnread(): Promise<Record<string, number>> {
  return keptAccountsUnread(await activeUserId());
}
