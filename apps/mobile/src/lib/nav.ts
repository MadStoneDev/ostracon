import { router, type Href } from "expo-router";
import { isTabHref } from "./shell";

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

/**
 * Show a tab (Home, Connect, Messages, your profile, Notifications). From a
 * pushed screen the ones over the tabs close; pushing or replacing would put
 * a second copy of the tabs on the stack.
 */
export function goToTab(href: "/" | "/connect" | "/connect?tab=discover" | "/messages" | "/me" | "/notifications") {
  if (router.canDismiss()) router.dismissTo(href as Href);
  else router.navigate(href as Href);
}

/** Open one of the app's screens by href: a tab, or pushed on top. */
export function openHref(href: string) {
  if (isTabHref(href)) goToTab(href as Parameters<typeof goToTab>[0]);
  else router.push(href as Href);
}
