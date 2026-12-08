import type { Session, SupabaseClient } from "@supabase/supabase-js";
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
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/shared/legal";

const LIST_KEY = "ostracon.accounts";

export type Profile = {
  id: string;
  username: string | null;
  avatar_url: string | null;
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
  addSession: (session: Session) => Promise<{ ok: true } | { ok: false; error: string }>;
  switchTo: (userId: string) => Promise<void>;
  signOut: (userId?: string) => Promise<void>;
  refresh: () => Promise<void>;
  unlock: () => void;
  lockNow: () => void;
  setLocalProfile: (patch: Partial<Pick<StoredAccount, "username" | "avatarUrl" | "displayName">>) => Promise<void>;
};

const Ctx = createContext<AccountsState | null>(null);

async function saveList(list: AccountList) {
  await SecureStore.setItemAsync(LIST_KEY, JSON.stringify(list));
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

  const current = currentAccount(list);
  const supabase = current ? clientFor(current.userId) : null;

  const api = useMemo(
    () =>
      createApi(async () => {
        if (!supabase) return null;
        const { data } = await supabase.auth.getSession();
        return data.session?.access_token ?? null;
      }),
    [supabase],
  );

  const commit = useCallback(async (next: AccountList) => {
    listRef.current = next;
    setList(next);
    await saveList(next);
  }, []);

  // Load the saved list once.
  useEffect(() => {
    (async () => {
      const saved = parseAccountList(await SecureStore.getItemAsync(LIST_KEY));
      // Drop any account whose session has gone (signed out elsewhere, expired).
      let next = saved;
      for (const a of saved.accounts) {
        const { data } = await clientFor(a.userId).auth.getSession();
        if (!data.session) {
          next = removeAccount(next, a.userId);
          dropClient(a.userId);
        }
      }
      listRef.current = next;
      setList(next);
      if (next !== saved) await saveList(next);
      const cur = currentAccount(next);
      setLocked(cur ? await hasPin(cur.userId) : false);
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
    const [{ data: aal }, prof, priv, terms] = await Promise.all([
      sb.auth.mfa.getAuthenticatorAssuranceLevel(),
      sb.from("profiles").select("*").eq("id", acct.userId).maybeSingle(),
      sb.from("profile_private").select("date_of_birth, show_nsfw, settings").eq("user_id", acct.userId).maybeSingle(),
      sb
        .from("terms_acceptances")
        .select("accepted_at")
        .eq("user_id", acct.userId)
        .eq("terms_version", TERMS_VERSION)
        .eq("privacy_version", PRIVACY_VERSION)
        .limit(1)
        .maybeSingle(),
    ]);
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
    setGateState({
      userId: acct.userId,
      gate: gateFor({
        hasSession: true,
        needsMfa: !!aal && aal.nextLevel === "aal2" && aal.currentLevel === "aal1",
        locked: false,
        profile: p,
        dateOfBirth: pp?.date_of_birth ?? null,
        termsAccepted: terms.error ? null : !!terms.data,
      }),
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

  const currentId = current?.userId ?? null;
  useEffect(() => {
    if (!ready) return;
    setForegroundClient(currentId);
    loadGate().catch(() => setGateState({ userId: currentId, gate: currentId ? "app" : "sign-in" }));
  }, [ready, currentId, loadGate]);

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
    async (session: Session) => {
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
      setLocked(await hasPin(userId));
      await commit(switchAccount(listRef.current, userId));
    },
    [commit],
  );

  const signOut = useCallback(
    async (userId?: string) => {
      const id = userId ?? listRef.current.currentId;
      if (!id) return;
      const sb = clientFor(id);
      await unregisterAccount(id).catch(() => {});
      try {
        await sb.auth.signOut({ scope: "local" });
      } catch {
        // Signed out locally either way.
      }
      dropClient(id);
      const next = removeAccount(listRef.current, id);
      const nextCurrent = currentAccount(next);
      setLocked(nextCurrent ? await hasPin(nextCurrent.userId) : false);
      await commit(next);
    },
    [commit],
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
