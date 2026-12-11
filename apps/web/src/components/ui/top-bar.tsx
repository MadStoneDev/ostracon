"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconBell, IconInfoCircle, IconSearch } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";
import { SideDrawer } from "@/components/account/side-drawer";
import { useAppUnreadCounts } from "@/hooks/use-unread-counts";
import { hidesTopBar } from "@/lib/marketing";
import { isFullScreenPage, pageTitleFor } from "@/lib/shell";

/** Shared look for the bar's round 44px icon buttons. */
const iconButton =
  "press relative grid size-11 place-items-center rounded-full text-ink hover:bg-sand";

/** Opens the command palette (it listens for Cmd/Ctrl+K). */
export function openSearch() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
}

/**
 * The phone top bar (DESIGN.md Layout, Feed.dc.html): the Ostracon logo as
 * a button that opens the side drawer, the page heading (Feed, Connect,
 * Notifications, Messages…), then search and Notifications with an unread
 * dot. It stays put while the page scrolls; a page's tabs sit right under
 * it (PageTabs, sticky at the bar's height). Pages with their own header
 * (the landing page, sign-in, the lock screen) and the full-screen pages
 * (Write, New message) hide it. On desktop, inside the app shell, the left
 * rail replaces it (globals.css hides [data-top-bar] when the page has a
 * [data-app-rail]).
 */
export default function TopBar({ signedIn, version }: { signedIn: boolean; version: string }) {
  const pathname = usePathname();
  const counts = useAppUnreadCounts();
  const [drawer, setDrawer] = React.useState(false);
  if (hidesTopBar(pathname) || isFullScreenPage(pathname)) return null;

  if (!signedIn) {
    return (
      <header data-top-bar className="sticky top-0 z-40 bg-paper">
        <div className="flex h-14 w-full items-center justify-between gap-4 px-gutter md:px-6">
          <Link href="/" className="press -ml-1 flex min-h-tap items-center rounded-pill px-1" aria-label="Ostracon home">
            <Logo />
          </Link>
          <Link href="/info" className={iconButton} aria-label="About Ostracon">
            <IconInfoCircle size={22} aria-hidden="true" />
          </Link>
        </div>
      </header>
    );
  }

  const onNotifications = pathname?.startsWith("/notifications");
  const unread = counts.notifications;

  return (
    <header data-top-bar className="sticky top-0 z-40 bg-paper">
      <div className="flex h-14 w-full items-center gap-1.5 px-2 pt-1.5">
        <button
          type="button"
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={drawer}
          onClick={() => setDrawer(true)}
          className="press grid size-11 shrink-0 place-items-center rounded-field hover:bg-sand"
        >
          <Logo size={30} wordmark={false} />
        </button>
        <h1 className="min-w-0 flex-1 truncate font-reading text-[1.375rem] font-semibold leading-tight">
          {pageTitleFor(pathname)}
        </h1>
        <div className="flex items-center">
          {/* The Search page, as in the app (the bar shows on phones only;
              Ctrl+K still opens the command palette anywhere). */}
          <Link href="/search" className={iconButton} aria-label="Search">
            <IconSearch size={22} stroke={1.5} aria-hidden="true" />
          </Link>
          {!onNotifications && (
            <Link
              href="/notifications"
              className={iconButton}
              aria-label={unread > 0 ? `Notifications, ${unread} new` : "Notifications"}
            >
              <IconBell size={22} stroke={1.5} aria-hidden="true" />
              {unread > 0 && (
                <span
                  aria-hidden="true"
                  className={cn("absolute right-[11px] top-[10px] size-3 rounded-full border-2 border-paper bg-coral")}
                />
              )}
            </Link>
          )}
        </div>
      </div>
      <SideDrawer open={drawer} onOpenChange={setDrawer} version={version} />
    </header>
  );
}
