import { Directory, File, Paths } from "expo-file-system";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import { AppState, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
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
 * Everything the person has seen, per signed-in account (F.20): any screen
 * shows its cached copy at once and refreshes quietly
 * (packages/shared/src/view-cache.ts). Kept on disk across restarts, one
 * file per account in the app's documents folder (expo-file-system, already
 * part of the app: no new native module), except the inbox and
 * conversations, which stay in memory only. Signing an account out wipes
 * its file and memory (wipeAccountCache).
 */

export const viewCache = new ViewCache({ maxEntries: 150 });

/** How long a fetch counts as fresh: opening a screen again within this doesn't refetch. */
export const FRESH_MS = 15_000;

function folder(): Directory {
  return new Directory(Paths.document, "view-cache");
}

function fileFor(userId: string): File {
  // User ids are UUIDs; anything else never names a file.
  return new File(folder(), `${userId.replace(/[^a-zA-Z0-9-]/g, "")}.json`);
}

const hydrated = new Set<string>();

/**
 * Read an account's cache from disk into memory, once, before its first
 * screen renders (synchronous: a cold start shows the cached feed in the
 * first frame).
 */
export function hydrateAccount(userId: string): void {
  if (hydrated.has(userId)) return;
  hydrated.add(userId);
  try {
    const f = fileFor(userId);
    if (f.exists) viewCache.hydrate(userId, parseSnapshot(f.textSync()));
  } catch {
    // A missing or unreadable file is an empty cache.
  }
}

/** Feeds are trimmed to their first pages before they're written. */
function forDisk(snapshot: CacheSnapshot): CacheSnapshot {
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

async function flush() {
  timer = null;
  const accounts = [...dirty];
  dirty.clear();
  for (const userId of accounts) {
    if (!hydrated.has(userId)) continue; // wiped meanwhile
    try {
      const dir = folder();
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      await fileFor(userId).write(serialiseSnapshot(forDisk(viewCache.snapshot(userId))));
    } catch {
      // Best effort: the next change tries again.
    }
  }
}

viewCache.onChange((userId, key) => {
  if (key !== null && !isPersistable(key)) return;
  if (key === null) return; // a wipe deletes the file itself
  dirty.add(userId);
  timer ??= setTimeout(flush, 1500);
});

// Write straight away when the app goes to the background.
AppState.addEventListener("change", (state) => {
  if (state !== "active" && dirty.size) {
    if (timer) clearTimeout(timer);
    void flush();
  }
});

/**
 * A post was marked Sensitive: take it out of Hot for every account on this
 * device, including ones whose cache is only on disk so far.
 */
export function evictFromEveryHot(postId: string): void {
  try {
    const dir = folder();
    for (const f of dir.exists ? dir.list() : []) {
      if (f instanceof File && f.name.endsWith(".json")) hydrateAccount(f.name.slice(0, -".json".length));
    }
  } catch {
    // Nothing on disk.
  }
  evictFromHot(viewCache, postId);
}

/** Sign-out (here or "Sign out everywhere"): forget everything kept for the account. */
export function wipeAccountCache(userId: string): void {
  viewCache.wipe(userId);
  hydrated.delete(userId);
  dirty.delete(userId);
  for (const k of [...scrollOffsets.keys()]) if (k.startsWith(`${userId}|`)) scrollOffsets.delete(k);
  try {
    const f = fileFor(userId);
    if (f.exists) f.delete();
  } catch {
    // Nothing on disk.
  }
}

/** What "Show NSFW posts" doesn't change: yours, or not posts. */
const KEPT = ["gate", "feed-tab", "me-drafts", "inbox", "conversation:", "profile-photos:", "appeal", "reader-style"];

/**
 * Forget every list and page loaded under an old setting (Show NSFW posts),
 * keeping who the account is, the feed's tab and the drafts. The tab
 * screens load again when they come back into view.
 */
export function forgetLists(userId: string): void {
  for (const k of viewCache.keys(userId)) if (!KEPT.some((p) => k.startsWith(p))) viewCache.delete(userId, k);
}

/** Start fetching a key (press-in on a post) unless it's fresh or already loading. */
export function prefetch<T>(userId: string, key: string, fetcher: () => Promise<T>, maxAge = FRESH_MS): void {
  if (isFresh(viewCache.get(userId, key), Date.now(), maxAge) || viewCache.isLoading(userId, key)) return;
  viewCache
    .dedupe(userId, key, async () => {
      const fresh = await fetcher();
      viewCache.set(userId, key, fresh);
      return fresh;
    })
    .catch(() => {});
}

/**
 * Put something already known in the cache (the feed's copy of a post),
 * unless a fresher copy is there. It's marked as old, so the screen that
 * shows it still checks the server.
 */
export function seed<T>(userId: string, key: string, data: T): void {
  if (!isFresh(viewCache.get(userId, key), Date.now(), FRESH_MS)) viewCache.set(userId, key, data, 0);
}

export type Cached<T> = {
  data: T | undefined;
  /** Nothing to show yet and a fetch is running. */
  loading: boolean;
  /** A fetch is running with something on screen. */
  refreshing: boolean;
  /** The last fetch failed (shown only when there's nothing cached). */
  error: unknown;
  /** Fetch again now; resolves when it's done. */
  refresh: () => Promise<void>;
  /** Change the cached value (optimistic updates, removals). */
  mutate: (fn: (old: T | undefined) => T | undefined) => void;
};

/**
 * Stale-while-revalidate for one key of the current account: the cached
 * value straight away, a quiet fetch when it's older than `maxAge`, and the
 * result merged by `receive` (default: replace). One fetch per key at a
 * time, shared with prefetches.
 */
export function useCached<T>(
  userId: string,
  key: string | null,
  fetcher: () => Promise<T>,
  options: { maxAge?: number; receive?: (old: T | undefined, fresh: T) => T } = {},
): Cached<T> {
  const fetcherRef = useRef(fetcher);
  const receiveRef = useRef(options.receive);
  useEffect(() => {
    fetcherRef.current = fetcher;
    receiveRef.current = options.receive;
  });
  const maxAge = options.maxAge ?? FRESH_MS;

  const subscribe = useCallback((fn: () => void) => (key ? viewCache.subscribe(userId, key, fn) : () => {}), [userId, key]);
  const entry = useSyncExternalStore(subscribe, () => (key ? viewCache.get<T>(userId, key) : undefined)) as CacheEntry<T> | undefined;
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const refresh = useCallback(async () => {
    if (!key) return;
    setFetching(true);
    try {
      await viewCache.dedupe(userId, key, async () => {
        const fresh = await fetcherRef.current();
        const old = viewCache.get<T>(userId, key)?.data;
        viewCache.set(userId, key, receiveRef.current ? receiveRef.current(old, fresh) : fresh);
        return fresh;
      });
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setFetching(false);
    }
  }, [userId, key]);

  useEffect(() => {
    if (!key) return;
    setError(null);
    if (!isFresh(viewCache.get(userId, key), Date.now(), maxAge)) void refresh();
    else if (viewCache.isLoading(userId, key)) {
      // A prefetch is running: wait on it so `refreshing` is right.
      void refresh();
    }
  }, [userId, key, maxAge, refresh]);

  const mutate = useCallback(
    (fn: (old: T | undefined) => T | undefined) => {
      if (key) viewCache.update<T>(userId, key, fn);
    },
    [userId, key],
  );

  return {
    data: entry?.data,
    loading: !entry && (fetching || (!!key && !error)),
    refreshing: !!entry && fetching,
    error: entry ? null : error,
    refresh,
    mutate,
  };
}

/** Scroll positions per account and list (in memory: a restart starts at the top). */
const scrollOffsets = new Map<string, number>();

type Scrollable = {
  scrollToOffset?: (p: { offset: number; animated?: boolean }) => void;
  scrollTo?: (p: { y: number; animated?: boolean }) => void;
};

/**
 * Keep a list's scroll position when the person leaves and comes back
 * (another tab, a pushed screen, the same profile opened again). Spread
 * the result onto the FlatList or ScrollView whose ref is passed.
 */
export function useScrollMemory(userId: string, key: string, ref: React.RefObject<Scrollable | null>) {
  const id = `${userId}|${key}`;
  const saved = scrollOffsets.get(id) ?? 0;
  const restored = useRef(saved <= 0);
  const tries = useRef(0);
  return {
    scrollEventThrottle: 32,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!restored.current) return;
      scrollOffsets.set(id, e.nativeEvent.contentOffset.y);
    },
    onContentSizeChange: (_w: number, h: number) => {
      if (restored.current) return;
      const target = Math.min(saved, Math.max(0, h));
      const list = ref.current;
      if (list?.scrollToOffset) list.scrollToOffset({ offset: target, animated: false });
      else list?.scrollTo?.({ y: target, animated: false });
      // Done once the content is tall enough (or after a few tries).
      if (h >= saved || ++tries.current > 6) restored.current = true;
    },
  };
}

/** Back to the top of a list (the new-posts pill, pull to refresh). */
export function forgetScroll(userId: string, key: string) {
  scrollOffsets.delete(`${userId}|${key}`);
}

/**
 * Refresh quietly when a screen that stays mounted (a bottom tab) comes
 * back into view, or the app comes back to the front, if what it shows is
 * older than `maxAge`.
 */
export function useRevalidateOnFocus(userId: string, key: string | null, refresh: () => Promise<void>, maxAge = FRESH_MS) {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      // The first focus is the mount, which useCached already handles.
      if (first.current) {
        first.current = false;
        return;
      }
      if (key && !isFresh(viewCache.get(userId, key), Date.now(), maxAge)) void refresh();
    }, [userId, key, refresh, maxAge]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && key && !isFresh(viewCache.get(userId, key), Date.now(), maxAge)) void refresh();
    });
    return () => sub.remove();
  }, [userId, key, refresh, maxAge]);
}
