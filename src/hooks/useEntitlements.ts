import { useEffect, useState } from "react";
import { NO_ENTITLEMENTS, parseEntitlements, type Entitlements } from "@/lib/entitlements";
import { useSession } from "@/state/accounts";

/** One answer per account per app run, shared by every screen. */
const cache = new Map<string, Promise<Entitlements>>();

/** The current account's Ostracon+ perks (none until loaded, or if the check fails). */
export function useEntitlements(): Entitlements & { loaded: boolean } {
  const { api, userId } = useSession();
  const [state, setState] = useState<{ userId: string; value: Entitlements } | null>(null);

  useEffect(() => {
    let live = true;
    let pending = cache.get(userId);
    if (!pending) {
      pending = api
        .get<unknown>("/api/me/entitlements")
        .then(parseEntitlements)
        .catch(() => {
          cache.delete(userId);
          return NO_ENTITLEMENTS;
        });
      cache.set(userId, pending);
    }
    pending.then((value) => live && setState({ userId, value }));
    return () => {
      live = false;
    };
  }, [api, userId]);

  const loaded = state?.userId === userId;
  return { ...(loaded ? state.value : NO_ENTITLEMENTS), loaded };
}

/** Forget an account's answer (e.g. after subscribing on the website). */
export function forgetEntitlements(userId?: string) {
  if (userId) cache.delete(userId);
  else cache.clear();
}
