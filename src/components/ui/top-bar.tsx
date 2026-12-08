"use client";

import Link from "next/link";
import { IconInfoCircle, IconSearch } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuContent, MenuTrigger } from "@/components/ui/menu";
import { useCurrentAccount } from "@/components/account/current-account";
import {
  AccountCrisisDialog,
  AccountMenuItems,
  useAccountActions,
} from "@/components/account/account-menu";

/** Shared look for the bar's round 44px icon buttons. */
const iconButton =
  "press grid size-11 place-items-center rounded-full text-ink hover:bg-sand";

/** Opens the command palette (it listens for Cmd/Ctrl+K). */
export function openSearch() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
}

/**
 * The phone top bar: the logo on the left; search and the account menu on
 * the right (DESIGN.md "Layout"). The avatar opens the account menu, where
 * the account switcher appears in E.5. On desktop, inside the app shell,
 * the left rail replaces it (globals.css hides [data-top-bar] when the page
 * has a [data-app-rail]).
 */
export default function TopBar({ signedIn }: { signedIn: boolean }) {
  const { account } = useCurrentAccount();
  const actions = useAccountActions(signedIn);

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

              <Menu>
                <MenuTrigger
                  className={cn(iconButton, "data-[state=open]:bg-sand")}
                  aria-label={account ? `Account: @${account.username}` : "Account menu"}
                  disabled={actions.busy}
                >
                  <Avatar src={account?.avatarUrl} name={account?.username || "You"} size="sm" />
                </MenuTrigger>
                <MenuContent align="end">
                  <AccountMenuItems actions={actions} />
                </MenuContent>
              </Menu>
              <AccountCrisisDialog actions={actions} />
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
