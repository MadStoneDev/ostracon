"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { trimForStorage, type FeedView } from "@ostracon/shared/feed-refresh";
import {
  ViewCache,
  evictFromHot,
  isFresh,
  isPersistable,
  parseSnapshot,
  serialiseSnapshot,
  type CacheEntry,
  type CacheSnapshot,
} from "@ostracon/shared/view-cache";

/**
 * The website's copy of what the person has seen, per signed-in account
 * (F.20; packages/shared/src/view-cache.ts): kept in memory and in this
 * tab's sessionStorage (gone when the tab closes), so the feed comes back
 * at once on Back/Forward, on a reload and when it's opened again, and is
 * refreshed quietly. The inbox and conversations are never written to
 * sessionStorage. Signing out wipes the account's copy, and any copy for
 * an account no longer signed in is dropped on the next page load.
 *
 * Server-rendered pages (post, profile, messages, notifications) use
 * Next's client router cache instead (next.config.ts staleTimes) with
 * <QuietRefresh />.
 */

export const webCache = new ViewCache({ maxEntries: 100 });

export const FRESH_MS = 15_000;

const PREFIX = "ostracon.view-cache.";
const ACTIVE = `${PREFIX}active`;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const hydrated = new Set<string>();

/**
 * Load an account's copy from sessionStorage (once), and drop copies of
 * accounts that are no longer signed in on this browser.
 */
export function hydrateWebCache(accountId: string, signedIn: readonly string[]): void {
  const s = storage();
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (!k || !k.startsWith(PREFIX) || k === ACTIVE) continue;
    const id = k.slice(PREFIX.length);
    if (!signedIn.includes(id)) {
      s.removeItem(k);
      webCache.wipe(id);
    }
  }
  s.setItem(ACTIVE, accountId);
  if (hydrated.has(accountId)) return;
  hydrated.add(accountId);
  webCache.hydrate(accountId, parseSnapshot(s.getItem(PREFIX + accountId)));
}

function forStorage(snapshot: CacheSnapshot): CacheSnapshot {
  const entries: CacheSnapshot["entries"] = {};
  for (const [k, e] of Object.entries(snapshot.entries)) {
    const d = e.data as Partial<FeedView<{ id: string }>> | null;
    entries[k] =
      d && typeof d === "object" && Array.isArray(d.items) && "pending" in d
        ? { data: trimForStorage(d as FeedView<{ id: string }>), at: e.at }
        : e;
  }
  return { ...snapshot, entries };
}

const dirty = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const s = storage();
  for (const id of dirty) {
    if (!hydrated.has(id)) continue;
    try {
      s?.setItem(PREFIX + id, serialiseSnapshot(forStorage(webCache.snapshot(id))));
    } catch {
      // Full or blocked: memory still has it.
    }
  }
  dirty.clear();
}

webCache.onChange((id, key) => {
  if (key === null || !isPersistable(key)) return;
  dirty.add(id);
  timer ??= setTimeout(flush, 1000);
});

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (dirty.size) flush();
  });
}

/**
 * A post was marked Sensitive: take it out of Hot for every account on this
 * browser tab, including copies only in sessionStorage.
 */
export function evictFromWebHot(postId: string): void {
  evictFromHot(webCache, postId);
  const s = storage();
  if (!s) return;
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k?.startsWith(PREFIX) || k === ACTIVE || hydrated.has(k.slice(PREFIX.length))) continue;
    const id = k.slice(PREFIX.length);
    const stored = new ViewCache({ maxEntries: 1000 });
    stored.hydrate(id, parseSnapshot(s.getItem(k)));
    evictFromHot(stored, postId);
    try {
      s.setItem(k, serialiseSnapshot(stored.snapshot(id)));
    } catch {
      s.removeItem(k);
    }
  }
}

/** Sign-out: forget everything kept for the account signed in on this tab. */
export function wipeActiveWebCache(): void {
  const s = storage();
  const id = s?.getItem(ACTIVE);
  if (!id) return;
  webCache.wipe(id);
  hydrated.delete(id);
  dirty.delete(id);
  for (const k of [...scrollPositions.keys()]) if (k.startsWith(`${id}|`)) scrollPositions.delete(k);
  s?.removeItem(PREFIX + id);
  s?.removeItem(ACTIVE);
}

/** The account this tab last showed cached pages for (loading screens read with it). */
export function activeWebAccount(): string | null {
  return storage()?.getItem(ACTIVE) ?? null;
}

/** Put a known copy in (the feed's post, before its page opens), unless a fresher one is there. */
export function seedWebCache<T>(accountId: string, key: string, data: T): void {
  if (!isFresh(webCache.get(accountId, key), Date.now(), FRESH_MS)) webCache.set(accountId, key, data, 0);
}

/** The value for a key, live (undefined during server render and hydration). */
export function useWebCacheEntry<T>(accountId: string | null, key: string | null): CacheEntry<T> | undefined {
  const subscribe = useCallback(
    (fn: () => void) => (accountId && key ? webCache.subscribe(accountId, key, fn) : () => {}),
    [accountId, key],
  );
  return useSyncExternalStore(
    subscribe,
    () => (accountId && key ? webCache.get<T>(accountId, key) : undefined),
    () => undefined,
  );
}

/**
 * Stale-while-revalidate for one key: the cached value at once, a quiet
 * fetch when it's older than `maxAge`, merged by `receive`.
 */
export function useWebCached<T>(
  accountId: string,
  key: string,
  fetcher: () => Promise<T>,
  options: { maxAge?: number; receive?: (old: T | undefined, fresh: T) => T; signedIn?: readonly string[] } = {},
) {
  const fetcherRef = useRef(fetcher);
  const receiveRef = useRef(options.receive);
  useEffect(() => {
    fetcherRef.current = fetcher;
    receiveRef.current = options.receive;
  });
  const signedIn = options.signedIn;
  const signedInKey = (signedIn ?? [accountId]).join(",");
  // sessionStorage into memory before the first paint (a full page load
  // renders the server's empty state first anyway, during hydration).
  useLayoutEffect(() => {
    hydrateWebCache(accountId, signedInKey.split(","));
  }, [accountId, signedInKey]);
  const entry = useWebCacheEntry<T>(accountId, key);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maxAge = options.maxAge ?? FRESH_MS;

  const refresh = useCallback(async () => {
    setFetching(true);
    try {
      await webCache.dedupe(accountId, key, async () => {
        const fresh = await fetcherRef.current();
        const old = webCache.get<T>(accountId, key)?.data;
        webCache.set(accountId, key, receiveRef.current ? receiveRef.current(old, fresh) : fresh);
        return fresh;
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this");
    } finally {
      setFetching(false);
    }
  }, [accountId, key]);

  useEffect(() => {
    // After this effect (refresh sets state).
    if (!isFresh(webCache.get(accountId, key), Date.now(), maxAge) || webCache.isLoading(accountId, key)) {
      void Promise.resolve().then(refresh);
    }
  }, [accountId, key, maxAge, refresh, signedInKey]);

  const mutate = useCallback(
    (fn: (old: T | undefined) => T | undefined) => webCache.update<T>(accountId, key, fn),
    [accountId, key],
  );

  return { data: entry?.data, fetching, error, refresh, mutate };
}

/** Window scroll positions per account and list (this tab, in memory). */
const scrollPositions = new Map<string, number>();

export function saveScroll(accountId: string, key: string, y: number) {
  scrollPositions.set(`${accountId}|${key}`, y);
}

export function savedScroll(accountId: string, key: string): number | undefined {
  return scrollPositions.get(`${accountId}|${key}`);
}
