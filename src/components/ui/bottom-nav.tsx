"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useState } from "react";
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
import { createClient } from "@/utils/supabase/client";

type Item = {
  href: string;
  label: string;
  icon: Icon;
  activeIcon: Icon;
  match: (pathname: string) => boolean;
  badge?: number;
};

/**
 * The phone bottom nav (DESIGN.md "Layout"): Home, Communities, Write (a
 * raised coral circle), Notifications and Messages. The current section gets
 * a sand pill. Unread counts stay live over Supabase realtime. Search lives
 * in the top bar; profile, settings and sign-out in the account menu.
 */
export default function BottomNav({ user = null }: { user?: User | null }) {
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);

  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  // Writing from a community page posts to that community.
  const communityName = pathname.startsWith("/connect/") ? pathname.split("/")[2] : "";
  const writeHref = communityName ? `/post/new?community=${communityName}` : "/post/new";

  // Fetch unread counts and subscribe to realtime updates
  useEffect(() => {
    if (!user) return;

    const fetchCounts = async () => {
      const [notifResult, msgResult] = await Promise.all([
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("read", false),
        supabase
          .from("conversation_participants")
          .select("conversation_id, last_read_at, conversations:conversation_id(last_message_at)")
          .eq("user_id", user.id),
      ]);

      setUnreadNotifications(notifResult.count || 0);

      let unread = 0;
      if (msgResult.data) {
        for (const p of msgResult.data) {
          // Typed as an array; a to-one join returns the row itself.
          const raw: unknown = p.conversations;
          const conv = (Array.isArray(raw) ? raw[0] : raw) as
            | { last_message_at: string | null }
            | null
            | undefined;
          if (conv?.last_message_at && (!p.last_read_at || new Date(conv.last_message_at) > new Date(p.last_read_at))) {
            unread++;
          }
        }
      }
      setUnreadMessages(unread);
    };

    fetchCounts();

    // Subscribe to new notifications for live badge updates
    const channel = supabase
      .channel(`nav-badges:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          setUnreadNotifications((prev) => prev + 1);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        () => {
          // Refetch message counts on new messages
          fetchCounts();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, supabase]);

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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)]"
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
