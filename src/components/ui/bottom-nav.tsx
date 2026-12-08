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
 * The phone bottom nav (DESIGN.md "Layout"): Home, Communities, Write (a
 * raised coral circle), Notifications and Messages. The current section gets
 * a sand pill. Unread counts come from AppNav (shared with the desktop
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
  const writeHref = writeHrefFor(pathname);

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

  const writing = pathname.startsWith("/post/new");

  return (
    <nav
      aria-label="Main"
      data-bottom-nav
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)]",
        desktopRail && "lg:hidden",
      )}
    >
      <ul className="mx-auto flex h-[76px] max-w-column items-center justify-around px-4 pb-2 pt-2">
        {left.map((item) => (
          <NavItem key={item.href} item={item} active={item.match(pathname)} />
        ))}
        <li>
          <Link
            href={writeHref}
            aria-label="Write"
            aria-current={writing ? "page" : undefined}
            className="press grid size-14 place-items-center rounded-full bg-coral text-on-coral shadow-write hover:bg-coral/90"
          >
            <IconPencil size={24} aria-hidden="true" />
          </Link>
        </li>
        {right.map((item) => (
          <NavItem key={item.href} item={item} active={item.match(pathname)} />
        ))}
      </ul>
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
