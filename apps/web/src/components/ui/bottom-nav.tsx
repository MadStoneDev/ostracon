"use client";

import Link from "next/link";
import React from "react";
import { usePathname } from "next/navigation";
import {
  IconHome,
  IconHomeFilled,
  IconMail,
  IconMailFilled,
  IconMessagePlus,
  IconPencil,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { useCurrentAccount } from "@/components/account/current-account";
import { useAppUnreadCounts, type UnreadCounts } from "@/hooks/use-unread-counts";
import { isFullScreenPage } from "@/lib/shell";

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
 * The phone bottom nav (DESIGN.md Layout, Feed.dc.html): Home, Connect, the
 * main button, Messages, and your avatar (your profile). Notifications live
 * in the TopBar. The main button is a 64px coral circle of its own (not one
 * of the links) breaking through the top of the bar, ringed in the bar's
 * colour; it writes, or starts a message in Messages. It's placed with
 * left/top, not transforms, so pressing it only scales it in place. The
 * current section gets a sand circle. With `desktopRail` it hides from
 * 1024px, where the rail takes over; full-screen pages (Write, New message)
 * hide it.
 */
export default function BottomNav({
  counts,
  desktopRail = false,
}: {
  counts?: UnreadCounts;
  desktopRail?: boolean;
}) {
  const pathname = usePathname();
  const shared = useAppUnreadCounts();
  const { account } = useCurrentAccount();
  const unreadMessages = (counts ?? shared).messages;
  const main = mainActionFor(pathname);
  const MainIcon = main.icon;
  if (isFullScreenPage(pathname)) return null;

  const left: Item[] = [
    { href: "/explore", label: "Home", icon: IconHome, activeIcon: IconHomeFilled, match: (p) => p.startsWith("/explore") },
    { href: "/connect", label: "Connect", icon: IconUsers, activeIcon: IconUsers, match: (p) => p.startsWith("/connect") },
  ];
  const messages: Item = {
    href: "/messages",
    label: "Messages",
    icon: IconMail,
    activeIcon: IconMailFilled,
    match: (p) => p.startsWith("/messages"),
    badge: unreadMessages,
  };
  const onProfile = pathname === "/profile" || (!!account && pathname === `/profile/${account.username}`);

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
        <ul className="flex h-[76px] items-center justify-around px-3 pb-2 pt-2">
          {left.map((item) => (
            <NavItem key={item.href} item={item} active={item.match(pathname)} />
          ))}
          {/* Room for the main button, which sits over the middle. */}
          <li aria-hidden="true" className="w-16 shrink-0" />
          <NavItem item={messages} active={messages.match(pathname)} />
          <li>
            <Link
              href="/profile"
              aria-label="Your profile"
              aria-current={onProfile ? "page" : undefined}
              className={cn("press grid size-12 place-items-center rounded-full", onProfile && "bg-sand")}
            >
              <Avatar
                src={account?.avatarUrl}
                name={account?.username || "You"}
                size="sm"
                className="size-[30px] ring-2 ring-sheet"
              />
            </Link>
          </li>
        </ul>
        <Link
          href={main.href}
          aria-label={main.label}
          aria-current={main.current ? "page" : undefined}
          className="press absolute left-[calc(50%-2rem)] top-[-26px] grid size-16 place-items-center rounded-full border-4 border-sheet bg-coral text-on-coral shadow-write hover:bg-coral/90"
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
