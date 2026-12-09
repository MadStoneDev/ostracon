/**
 * Signed-in accounts on this device (DESIGN.md "Who am I posting as"): up to
 * five, one current. Pure list logic; sessions themselves live in SecureStore
 * (src/state/accounts.tsx). Imports only packages/shared, so `node --test`
 * runs it.
 */

import { personName } from "@ostracon/shared/display-name";

export const MAX_ACCOUNTS = 5;

export type StoredAccount = {
  userId: string;
  email: string;
  username: string | null;
  avatarUrl: string | null;
  displayName: string | null;
  /** When it was last switched to (ms); orders the switcher. */
  lastUsedAt: number;
};

export type AccountList = {
  accounts: StoredAccount[];
  currentId: string | null;
};

export const EMPTY_ACCOUNTS: AccountList = { accounts: [], currentId: null };

export type AddResult =
  | { ok: true; list: AccountList; added: boolean }
  | { ok: false; error: string };

/**
 * Sign an account in (or refresh it if it's already here) and make it current.
 * A sixth account is refused: sign one out first.
 */
export function addAccount(list: AccountList, account: StoredAccount): AddResult {
  const existing = list.accounts.find((a) => a.userId === account.userId);
  if (existing) {
    return {
      ok: true,
      added: false,
      list: {
        accounts: list.accounts.map((a) => (a.userId === account.userId ? { ...a, ...account } : a)),
        currentId: account.userId,
      },
    };
  }
  if (list.accounts.length >= MAX_ACCOUNTS) {
    return {
      ok: false,
      error: `You can be signed in to ${MAX_ACCOUNTS} accounts at once. Sign out of one to add another.`,
    };
  }
  return {
    ok: true,
    added: true,
    list: { accounts: [...list.accounts, account], currentId: account.userId },
  };
}

export function canAddAccount(list: AccountList): boolean {
  return list.accounts.length < MAX_ACCOUNTS;
}

/** Switch to a signed-in account. Unknown ids change nothing. */
export function switchAccount(list: AccountList, userId: string, now = Date.now()): AccountList {
  if (!list.accounts.some((a) => a.userId === userId)) return list;
  return {
    accounts: list.accounts.map((a) => (a.userId === userId ? { ...a, lastUsedAt: now } : a)),
    currentId: userId,
  };
}

/**
 * Sign one account out. If it was current, the most recently used of the
 * others becomes current (or none: back to sign-in).
 */
export function removeAccount(list: AccountList, userId: string): AccountList {
  const accounts = list.accounts.filter((a) => a.userId !== userId);
  if (list.currentId !== userId) {
    return { accounts, currentId: accounts.some((a) => a.userId === list.currentId) ? list.currentId : null };
  }
  const next = [...accounts].sort((a, b) => b.lastUsedAt - a.lastUsedAt)[0];
  return { accounts, currentId: next ? next.userId : null };
}

export function currentAccount(list: AccountList): StoredAccount | null {
  return list.accounts.find((a) => a.userId === list.currentId) ?? null;
}

/** The others, most recently used first (the switcher's list). */
export function otherAccounts(list: AccountList): StoredAccount[] {
  return list.accounts
    .filter((a) => a.userId !== list.currentId)
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
}

/** Update the cached profile bits (after setup or a profile edit). */
export function updateAccountProfile(
  list: AccountList,
  userId: string,
  patch: Partial<Pick<StoredAccount, "username" | "avatarUrl" | "displayName">>,
): AccountList {
  return {
    ...list,
    accounts: list.accounts.map((a) => (a.userId === userId ? { ...a, ...patch } : a)),
  };
}

/** Parse what was saved; anything malformed is dropped rather than crashing. */
export function parseAccountList(raw: string | null | undefined): AccountList {
  if (!raw) return EMPTY_ACCOUNTS;
  try {
    const data = JSON.parse(raw) as { accounts?: unknown; currentId?: unknown };
    const accounts = Array.isArray(data.accounts)
      ? (data.accounts as Record<string, unknown>[])
          .filter((a) => a && typeof a.userId === "string" && typeof a.email === "string")
          .slice(0, MAX_ACCOUNTS)
          .map(
            (a): StoredAccount => ({
              userId: a.userId as string,
              email: a.email as string,
              username: typeof a.username === "string" ? a.username : null,
              avatarUrl: typeof a.avatarUrl === "string" ? a.avatarUrl : null,
              displayName: typeof a.displayName === "string" ? a.displayName : null,
              lastUsedAt: typeof a.lastUsedAt === "number" ? a.lastUsedAt : 0,
            }),
          )
      : [];
    const currentId =
      typeof data.currentId === "string" && accounts.some((a) => a.userId === data.currentId)
        ? data.currentId
        : (accounts[0]?.userId ?? null);
    return { accounts, currentId };
  } catch {
    return EMPTY_ACCOUNTS;
  }
}

/** The account's one name: display name, else "@handle" (else the email). */
export function accountLabel(a: Pick<StoredAccount, "username" | "displayName" | "email">): string {
  if (!a.username) return a.email;
  return personName(a.displayName, a.username);
}

/** SecureStore keys may only hold [A-Za-z0-9._-]. */
export function sessionKey(userId: string): string {
  return `ostracon.session.${userId.replace(/[^A-Za-z0-9._-]/g, "_")}`;
}

/**
 * Split a value into chunks for SecureStore (Android warns over 2 KB a value;
 * a Supabase session is bigger). Returns the chunks in order.
 */
export function chunkString(value: string, size = 1800): string[] {
  if (size <= 0) throw new Error("size must be positive");
  const out: string[] = [];
  for (let i = 0; i < value.length; i += size) out.push(value.slice(i, i + size));
  return out.length ? out : [""];
}
