"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconBell,
  IconBellFilled,
  IconHome,
  IconHomeFilled,
  IconMail,
  IconMailFilled,
  IconSearch,
  IconUser,
  IconUserFilled,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";
import { AccountButton } from "@/components/account/account-button";
import { mainActionFor } from "@/components/ui/bottom-nav";
import type { UnreadCounts } from "@/hooks/use-unread-counts";

type RailItem = {
  href: string;
  label: string;
  icon: Icon;
  activeIcon: Icon;
  match: (pathname: string) => boolean;
  count?: number;
};

/**
 * The desktop left rail (Desktop.dc.html), from 1024px: the logo; Home,
 * Communities, Search, Notifications, Messages and Profile (with unread
 * counts); the coral Write button; and the account button at the bottom.
 * The page marks itself with data-app-rail so the phone TopBar steps aside
 * (globals.css).
 */
export function SideRail({ counts, version, className }: { counts: UnreadCounts; version?: string; className?: string }) {
  const pathname = usePathname();
  const main = mainActionFor(pathname);

  const items: RailItem[] = [
    { href: "/explore", label: "Home", icon: IconHome, activeIcon: IconHomeFilled, match: (p) => p.startsWith("/explore") },
    { href: "/connect", label: "Communities", icon: IconUsers, activeIcon: IconUsers, match: (p) => p.startsWith("/connect") },
    { href: "/search", label: "Search", icon: IconSearch, activeIcon: IconSearch, match: (p) => p.startsWith("/search") },
    {
      href: "/notifications",
      label: "Notifications",
      icon: IconBell,
      activeIcon: IconBellFilled,
      match: (p) => p.startsWith("/notifications"),
      count: counts.notifications,
    },
    {
      href: "/messages",
      label: "Messages",
      icon: IconMail,
      activeIcon: IconMailFilled,
      match: (p) => p.startsWith("/messages"),
      count: counts.messages,
    },
    { href: "/profile", label: "Profile", icon: IconUser, activeIcon: IconUserFilled, match: (p) => p === "/profile" || p.startsWith("/profile/edit") },
  ];

  return (
    <nav
      aria-label="Main"
      data-app-rail
      className={cn("sticky top-0 h-dvh flex-col gap-1 px-3 py-6", className)}
    >
      <Link
        href="/explore"
        aria-label="Ostracon home"
        className="press mb-4 flex min-h-tap items-center self-start rounded-pill px-3"
      >
        <Logo />
      </Link>

      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const active = item.match(pathname);
          const Glyph = active ? item.activeIcon : item.icon;
          const count = item.count ?? 0;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "press flex min-h-12 items-center gap-3.5 rounded-field-lg px-3.5 text-[1rem] text-ink",
                  active ? "bg-sand font-semibold" : "hover:bg-sand/70",
                )}
              >
                <Glyph size={22} aria-hidden="true" />
                {item.label}
                {count > 0 && (
                  <span className="ml-auto inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-pill bg-coral px-1.5 text-ui-xs font-semibold tabular-nums text-on-coral">
                    {count > 99 ? "99+" : count}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <Link
        href={main.href}
        aria-current={main.current ? "page" : undefined}
        className="press mt-3.5 flex h-[50px] items-center justify-center gap-2 rounded-pill bg-coral text-ui-lg font-semibold text-on-coral hover:bg-coral/90"
      >
        <main.icon size={20} aria-hidden="true" />
        {main.label}
      </Link>

      <div className="flex-1" />

      <AccountButton version={version} />
    </nav>
  );
}
