"use client";

import Link from "next/link";
import React from "react";
import { usePathname } from "next/navigation";
import {
  IconBell,
  IconBellFilled,
  IconHome,
  IconHomeFilled,
  IconMail,
  IconMailFilled,
  IconMessagePlus,
  IconPencil,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";

import { User } from "@supabase/supabase-js";
import { cn } from "@/lib/utils";
import { useUnreadCounts, type UnreadCounts } from "@/hooks/use-unread-counts";

type Item = {
  href: string;
  label: string;
  icon: Icon;
  activeIcon: Icon;
  match: (pathname: string) => boolean;
  badge?: number;
};

/** Writing from a community page posts to that community. */
export function writeHrefFor(pathname: string): string {
  const communityName = pathname.startsWith("/connect/") ? pathname.split("/")[2] : "";
  return communityName ? `/post/new?community=${communityName}` : "/post/new";
}

/**
 * The main button (the coral circle on phones, the rail's coral button on
 * desktop): Write everywhere, New message while in Messages. It's the only
 * way to start a conversation there (F.21).
 */
export function mainActionFor(pathname: string): { href: string; label: string; icon: Icon; current: boolean } {
  if (pathname.startsWith("/messages")) {
    return { href: "/messages/new", label: "New message", icon: IconMessagePlus, current: pathname === "/messages/new" };
  }
  return { href: writeHrefFor(pathname), label: "Write", icon: IconPencil, current: pathname.startsWith("/post/new") };
}

/**
 * The phone bottom nav (DESIGN.md "Layout"): Home, Communities,
 * Notifications and Messages, and the main button: a 64px coral circle of
 * its own (not one of the links) breaking through the top of the bar,
 * ringed in the bar's colour. It writes, or starts a message in Messages.
 * The current section gets a sand circle. Unread counts come from AppNav (shared with the desktop
 * rail); given only a user, it loads them itself. With `desktopRail` it
 * hides from 1024px, where the rail takes over.
 */
export default function BottomNav({
  user = null,
  counts,
  desktopRail = false,
}: {
  user?: User | null;
  counts?: UnreadCounts;
  desktopRail?: boolean;
}) {
  const pathname = usePathname();
  const own = useUnreadCounts(counts ? null : user?.id);
  const unreadNotifications = (counts ?? own).notifications;
  const unreadMessages = (counts ?? own).messages;
  const main = mainActionFor(pathname);
  const MainIcon = main.icon;

  const left: Item[] = [
    { href: "/explore", label: "Home", icon: IconHome, activeIcon: IconHomeFilled, match: (p) => p.startsWith("/explore") },
    { href: "/connect", label: "Communities", icon: IconUsers, activeIcon: IconUsers, match: (p) => p.startsWith("/connect") },
  ];
  const right: Item[] = [
    {
      href: "/notifications",
      label: "Notifications",
      icon: IconBell,
      activeIcon: IconBellFilled,
      match: (p) => p.startsWith("/notifications"),
      badge: unreadNotifications,
    },
    {
      href: "/messages",
      label: "Messages",
      icon: IconMail,
      activeIcon: IconMailFilled,
      match: (p) => p.startsWith("/messages"),
      badge: unreadMessages,
    },
  ];

  return (
    <nav
      aria-label="Main"
      data-bottom-nav
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)]",
        desktopRail && "lg:hidden",
      )}
    >
      <div className="relative mx-auto max-w-column">
        <ul className="flex h-[76px] items-center justify-around px-4 pb-2 pt-2">
          {left.map((item) => (
            <NavItem key={item.href} item={item} active={item.match(pathname)} />
          ))}
          {/* Room for the main button, which sits over the middle. */}
          <li aria-hidden="true" className="w-16 shrink-0" />
          {right.map((item) => (
            <NavItem key={item.href} item={item} active={item.match(pathname)} />
          ))}
        </ul>
        <Link
          href={main.href}
          aria-label={main.label}
          aria-current={main.current ? "page" : undefined}
          className="press absolute left-1/2 top-0 grid size-16 -translate-x-1/2 -translate-y-[38%] place-items-center rounded-full bg-coral text-on-coral shadow-write ring-[5px] ring-sheet hover:bg-coral/90"
        >
          <MainIcon size={26} stroke={1.75} aria-hidden="true" />
        </Link>
      </div>
    </nav>
  );
}

function NavItem({ item, active }: { item: Item; active: boolean }) {
  const Glyph = active ? item.activeIcon : item.icon;
  const count = item.badge ?? 0;
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        aria-label={count > 0 ? `${item.label} (${count} unread)` : item.label}
        className={cn(
          "press relative grid size-12 place-items-center rounded-full",
          active ? "bg-sand text-ink" : "text-pencil hover:text-ink",
        )}
      >
        <Glyph size={22} aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-coral px-1 text-[10px] font-semibold leading-none text-on-coral ring-2 ring-sheet"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
    </li>
  );
}
