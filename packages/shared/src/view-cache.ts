/**
 * What the person has already seen, kept per signed-in account so any
 * screen can show it at once and refresh quietly (stale-while-revalidate,
 * F.20). Both apps use it: the app keeps a copy on disk across restarts
 * (src/state/cache.tsx in apps/mobile), the website in memory and
 * sessionStorage (apps/web/src/lib/view-cache.ts).
 *
 * Message and conversation contents are never written to disk: keys that
 * start with a memory-only prefix stay in memory. Signing an account out
 * wipes everything kept for it. Pure, no dependencies.
 */

export type CacheEntry<T = unknown> = {
  data: T;
  /** When it was fetched (ms since the epoch). */
  at: number;
};

export type CacheSnapshot = {
  v: typeof SNAPSHOT_VERSION;
  entries: Record<string, CacheEntry>;
};

export const SNAPSHOT_VERSION = 1;

/** The inbox and conversations: kept in memory only, never on disk. */
export const MEMORY_ONLY_PREFIXES: readonly string[] = ["inbox", "conversation:", "messages:"];

/** Whether a key may be written to disk (or sessionStorage). */
export function isPersistable(key: string): boolean {
  return !MEMORY_ONLY_PREFIXES.some((p) => key === p || key.startsWith(p));
}

/** Fetched less than `maxAgeMs` ago (a second fetch would be wasted). */
export function isFresh(entry: CacheEntry | undefined, now: number, maxAgeMs: number): boolean {
  return !!entry && now - entry.at >= 0 && now - entry.at < maxAgeMs;
}

/** Account keys and cache keys can't contain this. */
const SEP = "\u0000";

type Listener = () => void;

/**
 * An in-memory cache per account: least recently used entries go first
 * once an account holds more than `maxEntries`. Listeners hear about a
 * key (or every key of an account, after a wipe).
 */
export class ViewCache {
  private readonly maxEntries: number;
  private readonly accounts = new Map<string, Map<string, CacheEntry>>();
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly changeListeners = new Set<(account: string, key: string | null) => void>();

  constructor(options: { maxEntries?: number } = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 150);
  }

  private bucket(account: string, create: true): Map<string, CacheEntry>;
  private bucket(account: string, create?: false): Map<string, CacheEntry> | undefined;
  private bucket(account: string, create = false) {
    let b = this.accounts.get(account);
    if (!b && create) {
      b = new Map();
      this.accounts.set(account, b);
    }
    return b;
  }

  get<T>(account: string, key: string): CacheEntry<T> | undefined {
    return this.bucket(account)?.get(key) as CacheEntry<T> | undefined;
  }

  /** Store a value (now the most recently used) and tell listeners. */
  set<T>(account: string, key: string, data: T, at: number = Date.now()): void {
    const b = this.bucket(account, true);
    b.delete(key);
    b.set(key, { data, at });
    while (b.size > this.maxEntries) {
      const oldest = b.keys().next().value as string;
      b.delete(oldest);
      this.notify(account, oldest);
    }
    this.notify(account, key);
  }

  /**
   * Change a value in place (keeps its fetch time). Returning undefined
   * leaves it as it was.
   */
  update<T>(account: string, key: string, fn: (old: T | undefined) => T | undefined): void {
    const old = this.get<T>(account, key);
    const next = fn(old?.data);
    if (next === undefined || next === old?.data) return;
    this.set(account, key, next, old?.at ?? Date.now());
  }

  delete(account: string, key: string): void {
    if (this.bucket(account)?.delete(key)) this.notify(account, key);
  }

  keys(account: string): string[] {
    return [...(this.bucket(account)?.keys() ?? [])];
  }

  /** The accounts with something kept in memory. */
  accountKeys(): string[] {
    return [...this.accounts.keys()];
  }

  /** Everything kept for an account goes, and every screen showing it hears. */
  wipe(account: string): void {
    const b = this.accounts.get(account);
    this.accounts.delete(account);
    for (const k of [...this.inflight.keys()]) if (k.startsWith(account + SEP)) this.inflight.delete(k);
    for (const key of b?.keys() ?? []) this.notify(account, key);
    for (const fn of this.changeListeners) fn(account, null);
  }

  subscribe(account: string, key: string, fn: Listener): () => void {
    const id = account + SEP + key;
    let set = this.listeners.get(id);
    if (!set) {
      set = new Set();
      this.listeners.set(id, set);
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (!set.size) this.listeners.delete(id);
    };
  }

  /** Hear about any change (for writing to disk). */
  onChange(fn: (account: string, key: string | null) => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  private notify(account: string, key: string) {
    for (const fn of this.listeners.get(account + SEP + key) ?? []) fn();
    for (const fn of this.changeListeners) fn(account, key);
  }

  /**
   * One request per key at a time: a second caller (a screen opening while
   * a prefetch runs) shares the first one's promise.
   */
  dedupe<T>(account: string, key: string, run: () => Promise<T>): Promise<T> {
    const id = account + SEP + key;
    const running = this.inflight.get(id) as Promise<T> | undefined;
    if (running) return running;
    const p = run().finally(() => {
      if (this.inflight.get(id) === p) this.inflight.delete(id);
    });
    this.inflight.set(id, p);
    return p;
  }

  isLoading(account: string, key: string): boolean {
    return this.inflight.has(account + SEP + key);
  }

  /** What may be written to disk: every persistable entry, oldest first. */
  snapshot(account: string): CacheSnapshot {
    const entries: Record<string, CacheEntry> = {};
    for (const [k, e] of this.bucket(account) ?? []) if (isPersistable(k)) entries[k] = e;
    return { v: SNAPSHOT_VERSION, entries };
  }

  /**
   * Load a snapshot read from disk. Entries already in memory are newer and
   * win; memory-only keys in it (an older build) are dropped.
   */
  hydrate(account: string, snapshot: CacheSnapshot | null): void {
    if (!snapshot) return;
    const b = this.bucket(account, true);
    const loaded = new Map<string, CacheEntry>();
    for (const [k, e] of Object.entries(snapshot.entries)) {
      if (isPersistable(k) && !b.has(k)) loaded.set(k, e);
    }
    // Disk entries are older than anything in memory: put them first.
    const merged = new Map([...loaded, ...b]);
    this.accounts.set(account, merged);
    while (merged.size > this.maxEntries) merged.delete(merged.keys().next().value as string);
    for (const k of loaded.keys()) if (merged.has(k)) this.notify(account, k);
  }

  /** Change every entry of an account (see patchPostEverywhere). */
  patchAll(account: string, fn: (key: string, data: unknown) => unknown): void {
    for (const [k, e] of [...(this.bucket(account) ?? [])]) {
      const next = fn(k, e.data);
      if (next !== e.data && next !== undefined) {
        this.bucket(account, true).set(k, { data: next, at: e.at });
        this.notify(account, k);
      }
    }
  }
}

/** Read a snapshot written by serialiseSnapshot; null if it's not one. */
export function parseSnapshot(text: string | null | undefined): CacheSnapshot | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== "object") return null;
    const { v, entries } = raw as { v?: unknown; entries?: unknown };
    if (v !== SNAPSHOT_VERSION || !entries || typeof entries !== "object" || Array.isArray(entries)) return null;
    const out: Record<string, CacheEntry> = {};
    for (const [k, e] of Object.entries(entries as Record<string, unknown>)) {
      if (e && typeof e === "object" && "data" in e && typeof (e as CacheEntry).at === "number") {
        out[k] = { data: (e as CacheEntry).data, at: (e as CacheEntry).at };
      }
    }
    return { v: SNAPSHOT_VERSION, entries: out };
  } catch {
    return null;
  }
}

export function serialiseSnapshot(snapshot: CacheSnapshot): string {
  return JSON.stringify(snapshot);
}

type PostLike = { id: string };

function isPostLike(x: unknown, id: string): x is PostLike & Record<string, unknown> {
  return !!x && typeof x === "object" && (x as PostLike).id === id && "reactions" in (x as object);
}

function patchList<P>(list: unknown, id: string, patch: (p: P) => P): unknown {
  if (!Array.isArray(list)) return list;
  let changed = false;
  const out = list.map((x) => {
    if (!isPostLike(x, id)) return x;
    changed = true;
    return patch(x as P);
  });
  return changed ? out : list;
}

/** Hot's cache key in both apps (each feed tab is `feed:<tab>`). */
export const HOT_FEED_KEY = "feed:hot";

/** `data` without the post, wherever it's listed (the shapes patchPostEverywhere knows). */
function withoutPost(data: unknown, id: string): unknown {
  const keep = (x: unknown) => !isPostLike(x, id);
  if (Array.isArray(data)) return data.some((x) => !keep(x)) ? data.filter(keep) : data;
  if (!data || typeof data !== "object") return data;
  const obj = data as Record<string, unknown>;
  let next: Record<string, unknown> | null = null;
  for (const field of ["items", "posts"]) {
    const list = obj[field];
    if (Array.isArray(list) && list.some((x) => !keep(x))) (next ??= { ...obj })[field] = list.filter(keep);
  }
  const pending = obj.pending as { items?: unknown[] } | null | undefined;
  if (pending && Array.isArray(pending.items) && pending.items.some((x) => !keep(x))) {
    (next ??= { ...obj }).pending = { ...pending, items: pending.items.filter(keep) };
  }
  if (next && typeof next.newCount === "number") {
    const shown = new Set(((next.items as PostLike[] | undefined) ?? []).map((p) => p.id));
    const waiting = (next.pending as { items?: PostLike[] } | null)?.items ?? [];
    next.newCount = waiting.filter((p) => !shown.has(p.id)).length;
  }
  return next ?? data;
}

/**
 * Change one post wherever it's kept (a feed page, a profile tab, the post
 * screen), e.g. after reacting, so going back or opening it again shows
 * the change. Knows three shapes: a post, a list of posts, and an object
 * holding lists of posts (`items`, `posts`, `pending.items`). A post that's
 * now Sensitive leaves Hot instead.
 */
export function patchPostEverywhere<P extends PostLike>(
  cache: ViewCache,
  account: string,
  id: string,
  patch: (p: P) => P,
): void {
  let sensitive = false;
  const apply = (p: P): P => {
    const next = patch(p);
    if ((next as { isSensitive?: unknown }).isSensitive === true) sensitive = true;
    return next;
  };
  cache.patchAll(account, (_key, data) => {
    if (isPostLike(data, id)) return apply(data as unknown as P);
    if (Array.isArray(data)) return patchList(data, id, apply);
    if (!data || typeof data !== "object") return data;
    const obj = data as Record<string, unknown>;
    let next: Record<string, unknown> | null = null;
    for (const field of ["items", "posts"]) {
      const patched = patchList(obj[field], id, apply);
      if (patched !== obj[field]) (next ??= { ...obj })[field] = patched;
    }
    const pending = obj.pending as Record<string, unknown> | null | undefined;
    if (pending && typeof pending === "object") {
      const patched = patchList(pending.items, id, apply);
      if (patched !== pending.items) (next ??= { ...obj }).pending = { ...pending, items: patched };
    }
    return next ?? data;
  });
  if (sensitive) evictFromHot(cache, id);
}

/** A post that's now Sensitive is never in Hot (F.36): take it out of every account's cached copy. */
export function evictFromHot(cache: ViewCache, id: string): void {
  for (const account of cache.accountKeys()) {
    cache.patchAll(account, (key, data) => (key === HOT_FEED_KEY ? withoutPost(data, id) : data));
  }
}

/** The same, for posts just loaded somewhere else: whichever of them are Sensitive. */
export function evictSensitive(cache: ViewCache, posts: readonly { id: string; isSensitive?: boolean }[]): void {
  for (const p of posts) if (p.isSensitive) evictFromHot(cache, p.id);
}

/**
 * Take a post out of every cached list (deleted, reported, its author
 * blocked) and forget its own entry, so no screen shows it again.
 */
export function removePostEverywhere(cache: ViewCache, account: string, id: string): void {
  cache.patchAll(account, (_key, data) => withoutPost(data, id));
  cache.delete(account, postKey(id));
  cache.delete(account, commentsKey(id));
}

/** A post's cache key, shared so a feed can seed the post screen. */
export const postKey = (id: string) => `post:${id}`;
export const commentsKey = (id: string) => `comments:${id}`;
