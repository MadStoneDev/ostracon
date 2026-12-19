/**
 * Which bars show on which screen (DESIGN.md › Layout, F.37): the top bar
 * and the bottom nav stay on every screen inside the app; only Write, New
 * message, the modals and the chapter reader hide the nav (the keyboard does
 * too: src/components/BottomNav.tsx). Works on Expo Router's segments, so a
 * new screen has its bars without doing anything. Pure.
 */

/** The screens in src/app/(app)/(tabs): four in the nav, and Notifications from the bell. */
export type TabName = "index" | "connect" | "messages" | "me" | "notifications";

const TAB_NAMES: readonly TabName[] = ["index", "connect", "messages", "me", "notifications"];

/** Screens in (app) without the nav, as their segments. */
export const FULL_SCREENS: readonly string[] = ["write", "messages/new", "report", "add-account", "story/[id]/[chapterId]"];

export type ShellState = {
  /** The bottom nav shows. */
  nav: boolean;
  /** On a tab's own screen, not one pushed over it. */
  onTab: boolean;
  /** The highlighted tab; null for none; undefined for "the one underneath". */
  tab: TabName | null | undefined;
};

export function shellFor(segments: readonly string[]): ShellState {
  // Over the app (the crisis panel): nothing under it changes.
  if (segments[0] !== "(app)") return { nav: true, onTab: false, tab: undefined };
  if (segments[1] === "(tabs)" || segments.length === 1) {
    const name = (segments[2] ?? "index") as TabName;
    return { nav: true, onTab: true, tab: TAB_NAMES.includes(name) ? name : "index" };
  }
  const path = segments.slice(1).join("/");
  const nav = !FULL_SCREENS.includes(path);
  // A conversation belongs to Messages however it was opened; Search is the top bar's.
  const tab = path === "messages/[id]" ? "messages" : path === "search" ? null : undefined;
  return { nav, onTab: false, tab };
}

/** The app's hrefs that are tabs: go to the tab, never push a second copy of it. */
export function isTabHref(href: string): boolean {
  const path = href.split("?")[0];
  return path === "/" || ["/connect", "/messages", "/me", "/notifications"].includes(path);
}
