"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconInfoCircle, IconSearch } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";
import { AccountSheet } from "@/components/account/account-sheet";
import { hidesTopBar } from "@/lib/marketing";

/** Shared look for the bar's round 44px icon buttons. */
const iconButton =
  "press grid size-11 place-items-center rounded-full text-ink hover:bg-sand";

/** Opens the command palette (it listens for Cmd/Ctrl+K). */
export function openSearch() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
}

/**
 * The phone top bar: the logo on the left; search and the account menu on
 * the right (DESIGN.md "Layout"). The avatar opens the account sheet: the
 * accounts signed in on this browser, "Add another account" and "Sign out
 * of @handle" (account-sheet.tsx). Pages with their own header (the landing
 * page, sign-in, the lock screen) hide it. On desktop, inside the app shell,
 * the left rail replaces it (globals.css hides [data-top-bar] when the page
 * has a [data-app-rail]).
 */
export default function TopBar({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  if (hidesTopBar(pathname)) return null;

  return (
    <header
      data-top-bar
      className="sticky top-0 z-40 bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/80"
    >
      <div className="mx-auto flex h-16 w-full items-center justify-between gap-4 px-gutter md:px-6">
        <Link href="/" className="press -ml-1 flex min-h-tap items-center rounded-pill px-1" aria-label="Ostracon home">
          <Logo />
        </Link>

        <div className="flex items-center gap-1">
          {signedIn ? (
            <>
              <button type="button" className={iconButton} onClick={openSearch} aria-label="Search (Ctrl+K)">
                <IconSearch size={22} aria-hidden="true" />
              </button>

              <AccountSheet triggerClassName={cn(iconButton, "data-[state=open]:bg-sand")} />
            </>
          ) : (
            <Link href="/info" className={iconButton} aria-label="About Ostracon">
              <IconInfoCircle size={22} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
