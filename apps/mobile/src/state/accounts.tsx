import type { SupabaseClient } from "@supabase/supabase-js";
import type { NewSession } from "@/api/auth";
import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { createApi, type Api } from "@/api/http";
import { clientFor, dropClient, setForegroundClient } from "@/api/supabase";
import { unregisterAccount } from "@/push/registration";
import {
  EMPTY_ACCOUNTS,
  addAccount,
  currentAccount,
  parseAccountList,
  removeAccount,
  switchAccount,
  updateAccountProfile,
  type AccountList,
  type StoredAccount,
} from "@/lib/accounts";
import { gateFor, type Gate } from "@/lib/gate";
import { hasPin } from "@/lib/pin-store";
import { shouldLockOnResume } from "@/lib/pin";
import { isStaffAccount, staffStatus } from "@/lib/staff";
import { isPrompt, PromptQueue, type Prompt, type Refusal } from "@/lib/refusal";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";
import { hydrateAccount, viewCache, wipeAccountCache } from "./cache";

const LIST_KEY = "ostracon.accounts";

/**
 * The gate as last worked out, kept in the account's view cache (F.20): a
 * cold start for an account that was in the app opens the app straight
 * away while the gate is checked again in the background (any change, such
 * as a suspension or new Terms, takes over as soon as it's known). The
 * date of birth isn't kept.
 */
const GATE_KEY = "gate";
type CachedGate = { gate: Gate; profile: Profile | null; privateProfile: PrivateProfile | null };

export type Profile = {
  id: string;
  username: string | null;
  avatar_url: string | null;
  /** The profile banner (F.19). */
  cover_url?: string | null;
  /** What they picked (Ostracon+); shown only while they're a supporter. */
  profile_colour?: string | null;
  display_name: string | null;
  bio: string | null;
  account_status: string | null;
  suspended_until?: string | null;
  is_verified?: boolean | null;
  is_admin?: boolean | null;
  is_moderator?: boolean | null;
};

export type PrivateProfile = {
  date_of_birth: string | null;
  show_nsfw: boolean;
  settings: Record<string, unknown>;
};

type AccountsState = {
  ready: boolean;
  list: AccountList;
  current: StoredAccount | null;
  /** The current account's Supabase client (reads, Realtime). */
  supabase: SupabaseClient | null;
  /** The JSON API as the current account. */
  api: Api;
  gate: Gate | "loading";
  profile: Profile | null;
  privateProfile: PrivateProfile | null;
  /** Add an account from a fresh session (after the sign-in code). */
  addSession: (session: NewSession) => Promise<{ ok: true } | { ok: false; error: string }>;
  switchTo: (userId: string) => Promise<void>;
  /**
   * Sign an account out of this phone. With `everywhere`, every session of
   * that account ends on every device and its push tokens go (Settings ›
   * Security › Sign out everywhere); throws if the server refused.
   */
  signOut: (userId?: string, options?: { everywhere?: boolean }) => Promise<void>;
  refresh: () => Promise<void>;
  unlock: () => void;
  lockNow: () => void;
  setLocalProfile: (patch: Partial<Pick<StoredAccount, "username" | "avatarUrl" | "displayName">>) => Promise<void>;
  /** A refusal waiting on the person (two-step code, updated Terms); requests retry once it's settled. */
  prompt: Prompt | null;
  /** true: dealt with, retry the waiting requests; false: give up on them. */
  settlePrompt: (retry: boolean) => void;
};

const Ctx = createContext<AccountsState | null>(null);

async function saveList(list: AccountList) {
  await SecureStore.setItemAsync(LIST_KEY, JSON.stringify(list));
}

function tokenFor(sb: SupabaseClient) {
  return async () => (await sb.auth.getSession()).data.session?.access_token ?? null;
}

/** Whether the account accepted the current Terms: the server's answer, else the versions this build knows. */
async function termsAccepted(sb: SupabaseClient, userId: string): Promise<boolean | null> {
  try {
    const r = await createApi(tokenFor(sb)).get<{ accepted?: boolean }>("/api/account/terms");
    if (typeof r.accepted === "boolean") return r.accepted;
  } catch {
    // Refused (setup, status) or offline: fall back to reading the table.
  }
  const { data, error } = await sb
    .from("terms_acceptances")
    .select("accepted_at")
    .eq("user_id", userId)
    .eq("terms_version", TERMS_VERSION)
    .eq("privacy_version", PRIVACY_VERSION)
    .limit(1)
    .maybeSingle();
  return error ? null : !!data;
}

export function AccountsProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [list, setList] = useState<AccountList>(EMPTY_ACCOUNTS);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [privateProfile, setPrivateProfile] = useState<PrivateProfile | null>(null);
  /** The gate as last worked out, and for which account. */
  const [gateState, setGateState] = useState<{ userId: string | null; gate: Gate } | null>(null);
  const [locked, setLocked] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const listRef = useRef(list);
  const [queue] = useState(() => new PromptQueue());
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  /** Bumped when a refusal says the gate is out of date. */
  const [gateStale, setGateStale] = useState(0);

  const settlePrompt = useCallback((retry: boolean) => {
    queue.settle(retry);
    setPrompt(null);
  }, [queue]);

  const current = currentAccount(list);
  const supabase = current ? clientFor(current.userId) : null;

  // Two-step and Terms refusals wait for the person, then retry; the
  // account-status ones mean the gate is out of date.
  const onRefusal = useCallback(async (refusal: Refusal) => {
    if (!isPrompt(refusal)) {
      setGateStale((n) => n + 1);
      return false;
    }
    const { opened, done } = queue.join(refusal);
    if (opened) setPrompt(refusal);
    return done;
  }, [queue]);

  const api = useMemo(() => createApi(supabase ? tokenFor(supabase) : async () => null, { onRefusal }), [supabase, onRefusal]);

  const commit = useCallback(async (next: AccountList) => {
    listRef.current = next;
    setList(next);
    await saveList(next);
  }, []);

  // Load the saved list once.
  useEffect(() => {
    (async () => {
      const saved = parseAccountList(await SecureStore.getItemAsync(LIST_KEY));
      // Drop any account whose session has gone (signed out elsewhere,
      // expired). The sessions are read side by side, not one by one.
      const sessions = await Promise.all(
        saved.accounts.map(async (a) => ({ a, ok: !!(await clientFor(a.userId).auth.getSession()).data.session })),
      );
      let next = saved;
      for (const { a, ok } of sessions) {
        if (!ok) {
          next = removeAccount(next, a.userId);
          dropClient(a.userId);
          wipeAccountCache(a.userId);
        }
      }
      const cur = currentAccount(next);
      const [, pin] = await Promise.all([next !== saved ? saveList(next) : null, cur ? hasPin(cur.userId) : false]);
      if (cur) {
        // What this account saw last time, before its first screen renders.
        hydrateAccount(cur.userId);
        const last = viewCache.get<CachedGate>(cur.userId, GATE_KEY)?.data;
        if (last?.gate === "app") {
          setProfile(last.profile);
          setPrivateProfile(last.privateProfile);
          setGateState({ userId: cur.userId, gate: "app" });
        }
      }
      listRef.current = next;
      setList(next);
      setLocked(pin);
      setReady(true);
    })();
  }, []);

  const loadGate = useCallback(async () => {
    const acct = currentAccount(listRef.current);
    if (!acct) {
      setProfile(null);
      setPrivateProfile(null);
      setGateState({ userId: null, gate: "sign-in" });
      return;
    }
    const sb = clientFor(acct.userId);
    const { data: sessionData } = await sb.auth.getSession();
    if (!sessionData.session) {
      setGateState({ userId: acct.userId, gate: "sign-in" });
      return;
    }
    const [{ data: aal }, prof, priv] = await Promise.all([
      sb.auth.mfa.getAuthenticatorAssuranceLevel(),
      sb.from("profiles").select("*").eq("id", acct.userId).maybeSingle(),
      sb.from("profile_private").select("date_of_birth, show_nsfw, settings").eq("user_id", acct.userId).maybeSingle(),
    ]);
    const needsMfa = !!aal && aal.nextLevel === "aal2" && aal.currentLevel === "aal1";
    // The Terms come after two-step (the server asks for aal2 first).
    const accepted = needsMfa ? null : await termsAccepted(sb, acct.userId);
    const p = (prof.data as Profile | null) ?? null;
    const pp = priv.data
      ? {
          date_of_birth: (priv.data.date_of_birth as string | null) ?? null,
          show_nsfw: !!priv.data.show_nsfw,
          settings: (priv.data.settings as Record<string, unknown>) ?? {},
        }
      : null;
    setProfile(p);
    setPrivateProfile(pp);
    const gate = gateFor({
      hasSession: true,
      needsMfa,
      locked: false,
      profile: p,
      dateOfBirth: pp?.date_of_birth ?? null,
      termsAccepted: accepted,
    });
    setGateState({ userId: acct.userId, gate });
    viewCache.set<CachedGate>(acct.userId, GATE_KEY, {
      gate,
      profile: p,
      privateProfile: pp ? { ...pp, date_of_birth: null } : null,
    });
    if (p && (p.username !== acct.username || p.avatar_url !== acct.avatarUrl || p.display_name !== acct.displayName)) {
      await commit(
        updateAccountProfile(listRef.current, acct.userId, {
          username: p.username,
          avatarUrl: p.avatar_url,
          displayName: p.display_name,
        }),
      );
    }
  }, [commit]);

  useEffect(() => {
    if (gateStale) loadGate().catch(() => {});
  }, [gateStale, loadGate]);

  const currentId = current?.userId ?? null;
  useEffect(() => {
    if (!ready) return;
    setForegroundClient(currentId);
    // After a switch: the app at once if that's where the account was.
    const last = currentId ? viewCache.get<CachedGate>(currentId, GATE_KEY)?.data : undefined;
    if (currentId && last?.gate === "app") {
      setProfile(last.profile);
      setPrivateProfile(last.privateProfile);
      setGateState({ userId: currentId, gate: "app" });
    }
    loadGate().catch(() => setGateState({ userId: currentId, gate: currentId ? "app" : "sign-in" }));
  }, [ready, currentId, loadGate]);

  // Where Admin links go (src/lib/open.ts).
  const staff = isStaffAccount(profile, currentId);
  useEffect(() => staffStatus.set(staff), [staff]);

  // The gate for the current account; "loading" while it's being worked out
  // (after a switch). The PIN lock comes after sign-in and two-step.
  let gate: Gate | "loading" = "loading";
  if (ready && gateState && gateState.userId === currentId) {
    const base = gateState.gate;
    gate = locked && base !== "sign-in" && base !== "mfa" ? "lock" : base;
  }

  // Lock again after time in the background, if this account has a PIN.
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (state) => {
      if (state === "background" || state === "inactive") {
        backgroundedAt.current ??= Date.now();
        return;
      }
      if (state === "active") {
        const since = backgroundedAt.current;
        backgroundedAt.current = null;
        const acct = currentAccount(listRef.current);
        if (acct && shouldLockOnResume(since, Date.now()) && (await hasPin(acct.userId))) setLocked(true);
      }
    });
    return () => sub.remove();
  }, []);

  const addSession = useCallback(
    async (session: NewSession) => {
      const user = session.user;
      const result = addAccount(listRef.current, {
        userId: user.id,
        email: user.email ?? "",
        username: null,
        avatarUrl: null,
        displayName: null,
        lastUsedAt: Date.now(),
      });
      if (!result.ok) return result;
      const sb = clientFor(user.id);
      const { error } = await sb.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
      if (error) {
        dropClient(user.id);
        return { ok: false as const, error: "Couldn't save your sign-in. Please try again." };
      }
      setLocked(false);
      await commit(result.list);
      return { ok: true as const };
    },
    [commit],
  );

  const switchTo = useCallback(
    async (userId: string) => {
      if (userId === listRef.current.currentId) return;
      settlePrompt(false);
      hydrateAccount(userId);
      setLocked(await hasPin(userId));
      await commit(switchAccount(listRef.current, userId));
    },
    [commit, settlePrompt],
  );

  const signOut = useCallback(
    async (userId?: string, options?: { everywhere?: boolean }) => {
      const id = userId ?? listRef.current.currentId;
      if (!id) return;
      const sb = clientFor(id);
      if (options?.everywhere) {
        // Every device's push rows, then every session.
        await createApi(tokenFor(sb)).del("/api/push/subscribe", { all: true }).catch(() => undefined);
        const { error } = await sb.auth.signOut({ scope: "global" });
        if (error) throw error;
      }
      if (id === listRef.current.currentId) settlePrompt(false);
      await unregisterAccount(id).catch(() => {});
      try {
        if (!options?.everywhere) await sb.auth.signOut({ scope: "local" });
      } catch {
        // Signed out locally either way.
      }
      dropClient(id);
      // Everything this account saw goes with it, on disk and in memory.
      wipeAccountCache(id);
      const next = removeAccount(listRef.current, id);
      const nextCurrent = currentAccount(next);
      setLocked(nextCurrent ? await hasPin(nextCurrent.userId) : false);
      await commit(next);
    },
    [commit, settlePrompt],
  );

  const setLocalProfile = useCallback(
    async (patch: Partial<Pick<StoredAccount, "username" | "avatarUrl" | "displayName">>) => {
      const id = listRef.current.currentId;
      if (id) await commit(updateAccountProfile(listRef.current, id, patch));
    },
    [commit],
  );

  const value: AccountsState = {
    ready,
    list,
    current,
    supabase,
    api,
    gate,
    profile,
    privateProfile,
    addSession,
    switchTo,
    signOut,
    refresh: loadGate,
    unlock: () => setLocked(false),
    lockNow: () => setLocked(true),
    setLocalProfile,
    prompt,
    settlePrompt,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAccounts(): AccountsState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAccounts outside AccountsProvider");
  return ctx;
}

/** The current account's client, API and id; only inside the signed-in app. */
export function useSession() {
  const { supabase, api, current, profile, privateProfile } = useAccounts();
  if (!supabase || !current) throw new Error("useSession without a signed-in account");
  return { supabase, api, userId: current.userId, account: current, profile, privateProfile };
}
