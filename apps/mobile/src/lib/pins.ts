/**
 * The pinned posts at the top of a profile (Ostracon+), as the app keeps
 * them. Pure, for `node --test`.
 */
import { replaceWith, type FeedView } from "@ostracon/shared/feed-refresh";
import { MAX_PINNED_POSTS } from "@ostracon/shared/plus-perks";

/** Where a profile's pinned posts are cached. */
export const pinnedKey = (userId: string) => `profile-pinned:${userId}`;

/** The pinned posts after pinning (it goes first, as on the server) or unpinning one. */
export function withPin<P extends { id: string }>(view: FeedView<P>, post: P, on: boolean): FeedView<P> {
  const rest = view.items.filter((p) => p.id !== post.id);
  return replaceWith({ items: on ? [post, ...rest].slice(0, MAX_PINNED_POSTS) : rest, cursor: null });
}
