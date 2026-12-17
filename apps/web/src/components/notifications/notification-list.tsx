"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  IconAt,
  IconBell,
  IconHeart,
  IconMail,
  IconMessage,
  IconQuote,
  IconRepeat,
  IconShieldCheck,
  IconUserPlus,
  IconUsers,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { markAllNotificationsRead, markNotificationsRead } from "@/actions/notification-actions";
import { FilterChips } from "@/components/ui/filter-chips";
import { UNDER_TOP_BAR } from "@/components/ui/tabs";
import { reactionByKey } from "@ostracon/shared/reactions";
import {
  NOTIFICATIONS_EMPTY_BODY,
  NOTIFICATION_FILTERS,
  actorsLine,
  groupNotifications,
  notificationAction,
  notificationHref,
  notificationMatches,
  notificationIconName,
  notificationTime,
  notificationsEmptyTitle,
  systemNotificationText,
  type NotificationIconName,
  type NotificationFilter,
  type NotificationGroup,
  type NotificationItem,
} from "@ostracon/shared/notifications";

/**
 * Notifications (Notifications.dc.html): All, Replies & mentions and
 * Stories; unread rows highlighted with a coral dot; Mark all read; each
 * row opens what it's about. Repeated reactions to a post are one row
 * ("Nora and 11 others reacted Heard to your post").
 */
export default function NotificationList({
  notifications,
  currentUserId,
}: {
  notifications: NotificationItem[];
  currentUserId: string;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState(notifications);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [marking, setMarking] = useState(false);

  // The server's list wins whenever it's fetched again (router.refresh()).
  const [serverItems, setServerItems] = useState(notifications);
  if (serverItems !== notifications) {
    setServerItems(notifications);
    setItems(notifications);
  }

  // New ones arrive with their names and excerpts from the server.
  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${currentUserId}` },
        () => router.refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, supabase, router]);

  const groups = useMemo(
    () => groupNotifications(items.filter((n) => notificationMatches(n, filter))),
    [items, filter],
  );
  const anyUnread = items.some((n) => !n.read);

  const markRead = (ids: string[]) => {
    const set = new Set(ids);
    setItems((prev) => prev.map((n) => (set.has(n.id) ? { ...n, read: true } : n)));
    void markNotificationsRead(ids);
  };

  const markAll = async () => {
    setMarking(true);
    const before = items;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    const result = await markAllNotificationsRead();
    if (!result.success) setItems(before);
    setMarking(false);
    router.refresh();
  };

  return (
    <div className="flex flex-col">
      {/* Notifications.dc.html: the TopBar names the page on phones; the
          filters and Mark all read sit under it and stay put. */}
      <h1 className="hidden pt-2 font-reading text-h1 font-medium lg:block">Notifications</h1>
      <header className={cn(UNDER_TOP_BAR, "flex items-center gap-2 pb-2.5 pt-1 lg:pt-3")}>
        <div className="min-w-0 flex-1">
          <FilterChips<NotificationFilter>
            ariaLabel="Show"
            items={NOTIFICATION_FILTERS}
            value={filter}
            onChange={setFilter}
          />
        </div>
        <button
          type="button"
          onClick={markAll}
          disabled={!anyUnread || marking}
          className="press tap-extend h-9 shrink-0 rounded-pill px-3 text-ui-sm font-medium text-coral-ink hover:bg-sheet disabled:text-pencil disabled:opacity-60"
        >
          Mark all read
        </button>
      </header>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
          <IconBell size={36} className="text-pencil" aria-hidden="true" />
          <p className="font-reading text-title">{notificationsEmptyTitle(filter)}</p>
          <p className="max-w-xs text-ui text-pencil">{NOTIFICATIONS_EMPTY_BODY}</p>
        </div>
      ) : (
        <ul className="flex flex-col">
          {groups.map((g) => (
            <NotificationRow key={g.id} group={g} onOpen={() => g.unread && markRead(g.ids)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function iconFor(group: NotificationGroup, unread: boolean) {
  const n = group.lead;
  const size = 18;
  // Reactions to a post (F.34): up to three of the emoji used, most used first.
  const emoji = group.reactions.map((k) => reactionByKey(k)?.emoji).filter((e): e is string => !!e);
  if (emoji.length) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "flex flex-wrap items-center justify-center leading-none",
          emoji.length === 1 ? "text-[18px]" : emoji.length === 2 ? "gap-px text-[14px]" : "w-[28px] text-[13px]",
          !unread && "opacity-80",
        )}
      >
        {emoji.map((e, i) => (
          <span key={i}>{e}</span>
        ))}
      </span>
    );
  }
  const Glyph = ICONS[notificationIconName(n.type)];
  return <Glyph size={size} aria-hidden="true" />;
}

const ICONS: Record<NotificationIconName, typeof IconHeart> = {
  message: IconMessage,
  at: IconAt,
  "user-plus": IconUserPlus,
  mail: IconMail,
  repeat: IconRepeat,
  quote: IconQuote,
  users: IconUsers,
  "shield-check": IconShieldCheck,
  heart: IconHeart,
};

function NotificationRow({ group, onOpen }: { group: NotificationGroup; onOpen: () => void }) {
  const n = group.lead;
  const system = systemNotificationText(n.type);
  const who = actorsLine(group.actors.map((a) => a.name));
  const what = notificationAction(n.type);
  const detail =
    n.commentExcerpt && ["comment", "reply", "mention"].includes(n.type)
      ? `“${n.commentExcerpt}”`
      : n.post?.excerpt
        ? `“${n.post.excerpt}”`
        : null;

  return (
    <li>
      <Link
        href={notificationHref(n)}
        onClick={onOpen}
        className={cn(
          "flex gap-3 border-b border-rule px-2 py-3.5 transition-colors duration-160 ease-out hover:bg-sand/50",
          group.unread && "bg-sheet",
        )}
      >
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-full",
            group.unread ? "bg-coral text-on-coral" : "bg-sand text-pencil",
          )}
        >
          {iconFor(group, group.unread)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="text-ui-lg leading-snug">
            {system ?? (
              <>
                <strong className="font-semibold">{who}</strong> {what}
              </>
            )}
          </span>
          {detail && <span className="line-clamp-2 text-ui-sm leading-snug text-pencil">{detail}</span>}
          <span className="text-ui-xs text-pencil">
            <time dateTime={n.created_at ?? undefined}>{notificationTime(n.created_at)}</time>
          </span>
        </span>
        {group.unread && (
          <span className="mt-2 size-[9px] shrink-0 rounded-full bg-coral">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </Link>
    </li>
  );
}
