/**
 * A feed that never reorders itself under the person (F.20). The first
 * page fetched in the background is held back: posts already on screen are
 * updated where they are (counts, edits), and new ones wait behind an
 * "N new posts" pill until the person taps it or pulls to refresh.
 * Pure, for both apps.
 */

export type FeedView<P extends { id: string }> = {
  /** What's on screen, in the order it was shown. */
  items: P[];
  /** The cursor for the next page after `items`. */
  cursor: string | null;
  /** A fresh first page waiting to be brought in, or null. */
  pending: { items: P[]; cursor: string | null } | null;
  /** How many posts in `pending` aren't on screen. */
  newCount: number;
  /** The first page as fetched: how many posts and the cursor after them (for trimming). */
  first?: { count: number; cursor: string | null };
};

export function emptyFeedView<P extends { id: string }>(): FeedView<P> {
  return { items: [], cursor: null, pending: null, newCount: 0 };
}

/** Posts in `fresh` that aren't on screen. */
export function countNew<P extends { id: string }>(current: readonly P[], fresh: readonly P[]): number {
  const shown = new Set(current.map((p) => p.id));
  let n = 0;
  for (const p of fresh) if (!shown.has(p.id)) n++;
  return n;
}

/** The posts on screen, in the same order, each replaced by its fresh copy if there is one. */
export function updateInPlace<P extends { id: string }>(current: readonly P[], fresh: readonly P[]): P[] {
  const byId = new Map(fresh.map((p) => [p.id, p]));
  let changed = false;
  const out = current.map((p) => {
    const f = byId.get(p.id);
    if (f && f !== p) {
      changed = true;
      return f;
    }
    return p;
  });
  return changed ? out : (current as P[]);
}

/**
 * A fresh first page arrived in the background. With nothing on screen it's
 * shown straight away; otherwise posts on screen update where they are and
 * any new ones wait (pending) behind the pill. Order never changes.
 */
export function receiveFirstPage<P extends { id: string }>(
  view: FeedView<P>,
  page: { items: P[]; cursor: string | null },
): FeedView<P> {
  if (!view.items.length) return replaceWith(page);
  const items = updateInPlace(view.items, page.items);
  const newCount = countNew(view.items, page.items);
  if (newCount === 0) return { ...view, items, pending: null, newCount: 0 };
  return { ...view, items, pending: { items: page.items, cursor: page.cursor }, newCount };
}

/** Tapping the pill: the waiting first page replaces what's on screen. */
export function applyPending<P extends { id: string }>(view: FeedView<P>): FeedView<P> {
  if (!view.pending) return view;
  return replaceWith(view.pending);
}

/** Pull to refresh: the page the person asked for, shown at once. */
export function replaceWith<P extends { id: string }>(page: { items: P[]; cursor: string | null }): FeedView<P> {
  return { items: page.items, cursor: page.cursor, pending: null, newCount: 0, first: { count: page.items.length, cursor: page.cursor } };
}

/** The next page, appended (a post never shows twice: ranked pages can overlap). */
export function appendPage<P extends { id: string }>(
  view: FeedView<P>,
  page: { items: P[]; cursor: string | null },
): FeedView<P> {
  const seen = new Set(view.items.map((p) => p.id));
  return { ...view, items: [...view.items, ...page.items.filter((p) => !seen.has(p.id))], cursor: page.cursor };
}

/** Take a post out (deleted, author hidden), on screen and waiting. */
export function removeFromFeed<P extends { id: string }>(view: FeedView<P>, keep: (p: P) => boolean): FeedView<P> {
  const items = view.items.filter(keep);
  const pending = view.pending ? { ...view.pending, items: view.pending.items.filter(keep) } : null;
  return { ...view, items, pending, newCount: pending ? countNew(items, pending.items) : 0 };
}

/**
 * What the pill says: posts waiting in the background, or found over
 * Realtime (Following), whichever is more.
 */
export function newPostsLabel(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "1 new post" : `${count > 99 ? "99+" : count} new posts`;
}

/**
 * Keep a cached feed small enough to store: past `max` posts, only the
 * first page and its cursor, so paging carries on from there.
 */
export function trimForStorage<P extends { id: string }>(view: FeedView<P>, max = 60): FeedView<P> {
  if (view.items.length <= max) return view;
  const first = view.first ?? { count: max, cursor: null };
  return { items: view.items.slice(0, first.count), cursor: first.cursor, pending: null, newCount: 0, first };
}
