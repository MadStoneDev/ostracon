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
import { ReactionIcon } from "@/components/ui/reaction-icon";
import { reactionByKey } from "@ostracon/shared/reactions";
import {
  NOTIFICATION_FILTERS,
  actorsLine,
  groupNotifications,
  notificationAction,
  notificationHref,
  notificationMatches,
  notificationTime,
  systemNotificationText,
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
          <p className="font-reading text-title">
            {filter === "all" ? "Nothing yet" : filter === "mentions" ? "No replies or mentions yet" : "Nothing about stories yet"}
          </p>
          <p className="max-w-xs text-ui text-pencil">
            When people react, reply, follow you or message you, it shows up here.
          </p>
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

function iconFor(n: NotificationItem, unread: boolean) {
  const size = 18;
  if (n.type === "reaction") {
    const r = reactionByKey(n.reaction_key);
    if (r) return <ReactionIcon icon={r.icon} active={unread} size={size} />;
  }
  const props = { size, "aria-hidden": true as const };
  switch (n.type) {
    case "comment":
    case "reply":
      return <IconMessage {...props} />;
    case "mention":
      return <IconAt {...props} />;
    case "follow":
      return <IconUserPlus {...props} />;
    case "message":
      return <IconMail {...props} />;
    case "repost":
      return <IconRepeat {...props} />;
    case "quote":
      return <IconQuote {...props} />;
    case "community_invite":
    case "community_join_approved":
    case "community_join_rejected":
      return <IconUsers {...props} />;
    case "appeal_approved":
    case "appeal_rejected":
    case "moderation_action":
    case "age_warning":
      return <IconShieldCheck {...props} />;
    default:
      return <IconHeart {...props} />;
  }
}

function NotificationRow({ group, onOpen }: { group: NotificationGroup; onOpen: () => void }) {
  const n = group.lead;
  const system = systemNotificationText(n.type);
  const who = actorsLine(group.actors.map((a) => a.name));
  const what = notificationAction(n.type, reactionByKey(n.reaction_key)?.label);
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
          {iconFor(n, group.unread)}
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
