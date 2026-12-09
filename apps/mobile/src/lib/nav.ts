import { router, type Href } from "expo-router";

/**
 * Close a modal or go back. A screen opened first (a cold-start link, or a
 * guard redirect) has nothing under it, and `router.back()` then does
 * nothing: go to `fallback` instead (the feed, or the gate's screen when
 * signed out or locked).
 */
export function closeScreen(fallback: Href = "/") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
