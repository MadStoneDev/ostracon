import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Api } from "@/api/http";
import { NO_ENTITLEMENTS, parseEntitlements, type Entitlements } from "@/lib/entitlements";
import { useSession } from "@/state/accounts";

/** Asked again after this long, so a perk that has ended goes (and a new one comes) without a restart. */
const MAX_AGE_MS = 5 * 60_000;
/** After a failure: soon, but not once per post on screen. */
const RETRY_MS = 30_000;

type Known = { value: Entitlements; staleAt: number };

/** One answer per account, shared by every screen. */
const known = new Map<string, Known>();
const asking = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function keep(userId: string, value: Entitlements, forMs: number) {
  known.set(userId, { value, staleAt: Date.now() + forMs });
  for (const l of listeners) l();
}

/** Ask the server now (opening Settings › Ostracon+). A failure keeps the last answer. */
export function refreshEntitlements(api: Api, userId: string): Promise<void> {
  let pending = asking.get(userId);
  if (!pending) {
    pending = api
      .get<unknown>("/api/me/entitlements")
      .then((body) => keep(userId, parseEntitlements(body), MAX_AGE_MS))
      .catch(() => keep(userId, known.get(userId)?.value ?? NO_ENTITLEMENTS, RETRY_MS))
      .finally(() => asking.delete(userId));
    asking.set(userId, pending);
  }
  return pending;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The current account's Ostracon+ perks (none until loaded, or if the check fails). */
export function useEntitlements(): Entitlements & { loaded: boolean } {
  const { api, userId } = useSession();
  const entry = useSyncExternalStore(
    subscribe,
    useCallback(() => known.get(userId), [userId]),
  );
  useEffect(() => {
    const last = known.get(userId);
    if (!last || last.staleAt <= Date.now()) void refreshEntitlements(api, userId);
  }, [api, userId]);
  return { ...(entry?.value ?? NO_ENTITLEMENTS), loaded: !!entry };
}
