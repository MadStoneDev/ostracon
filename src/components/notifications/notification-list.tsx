"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

import {
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
} from "@/actions/notification-actions";
import UserAvatar from "@/components/ui/user-avatar";
import EmptyState from "@/components/ui/empty-state";
import { IconBellRinging } from "@tabler/icons-react";
import {
  IconHeart,
  IconMessage,
  IconUserPlus,
  IconCheck,
  IconTrash,
  IconChecks,
  IconGavel,
  IconShieldCheck,
  IconShieldX,
  IconUsers,
  IconAt,
} from "@tabler/icons-react";
import { reactionByKey, reactionNotificationText } from "@/lib/reactions";
import { ReactionIcon } from "@/components/ui/reaction-icon";
import { ANONYMOUS_AUTHOR_LABEL, ANONYMOUS_LABEL, isAnonymousAuthor } from "@/lib/anonymous";

type NotificationRow = {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: string;
  fragment_id: string | null;
  comment_id: string | null;
  /** For a 'reaction': which one (e.g. vent.hug). */
  reaction_key?: string | null;
  read: boolean | null;
  created_at: string | null;
  actor?: {
    username: string;
    avatar_url: string | null;
  } | null;
};

type NotificationListProps = {
  notifications: NotificationRow[];
  currentUserId?: string;
};

function getNotificationText(
  type: string,
  actorName: string,
  reactionKey?: string | null,
): string {
  switch (type) {
    case "comment":
      return `${actorName} commented on your post`;
    case "reply":
      return `${actorName} replied to your comment`;
    case "reaction":
      // "sal reacted Hug to your post"
      return reactionNotificationText(actorName, reactionKey);
    case "like":
      return `${actorName} reacted to your post`;
    case "follow":
      return `${actorName} started listening to you`;
    case "mention":
      return `${actorName} mentioned you`;
    case "appeal_approved":
      return "Your appeal has been approved";
    case "appeal_rejected":
      return "Your appeal has been reviewed";
    case "community_join_approved":
      return "Your community join request was approved";
    case "community_join_rejected":
      return "Your community join request was declined";
    case "moderation_action":
      return "A moderator took action on your content";
    case "comment_reaction":
      return `${actorName} liked your comment`;
    default:
      return `${actorName} interacted with you`;
  }
}

function getNotificationIcon(type: string, reactionKey?: string | null) {
  const reaction = type === "reaction" ? reactionByKey(reactionKey) : null;
  if (reaction) return <ReactionIcon icon={reaction.icon} size={20} />;
  switch (type) {
    case "comment":
    case "reply":
      return <IconMessage size={20} />;
    case "reaction":
    case "like":
    case "comment_reaction":
      return <IconHeart size={20} />;
    case "follow":
      return <IconUserPlus size={20} />;
    case "mention":
      return <IconAt size={20} />;
    case "appeal_approved":
      return <IconShieldCheck size={20} />;
    case "appeal_rejected":
      return <IconShieldX size={20} />;
    case "community_join_approved":
    case "community_join_rejected":
      return <IconUsers size={20} />;
    case "moderation_action":
      return <IconGavel size={20} />;
    default:
      return <IconMessage size={20} />;
  }
}

function getNotificationLink(notification: NotificationRow): string {
  if (notification.type === "follow" && notification.actor?.username) {
    return `/profile/${notification.actor.username}`;
  }
  if (
    notification.type === "appeal_approved" ||
    notification.type === "appeal_rejected"
  ) {
    return "/notifications";
  }
  if (
    notification.type === "community_join_approved" ||
    notification.type === "community_join_rejected"
  ) {
    return "/connect";
  }
  if (notification.fragment_id) {
    return `/post/${notification.fragment_id}`;
  }
  return "#";
}

function timeAgo(dateString: string): string {
  const now = new Date();
  const date = new Date(dateString);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return date.toLocaleDateString();
}

export default function NotificationList({
  notifications: initialNotifications,
  currentUserId,
}: NotificationListProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const hasUnread = notifications.some((n) => !n.read);

  // Real-time notification subscription
  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`notifications:${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${currentUserId}`,
        },
        async (payload) => {
          const newNotif = payload.new as NotificationRow;
          // Fetch the actor profile for the new notification
          if (newNotif.actor_id) {
            const { data: actor } = await supabase
              .from("profiles")
              .select("username, avatar_url")
              .eq("id", newNotif.actor_id)
              .single();
            if (actor) {
              newNotif.actor = actor;
            }
          }
          // Switching reactions replaces that person's earlier one.
          setNotifications((prev) => [
            newNotif,
            ...prev.filter(
              (n) =>
                !(
                  newNotif.type === "reaction" &&
                  n.type === "reaction" &&
                  n.actor_id === newNotif.actor_id &&
                  n.fragment_id === newNotif.fragment_id
                ),
            ),
          ]);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, supabase]);

  const handleMarkAllRead = async () => {
    setIsMarkingAll(true);
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, read: true })),
    );

    const result = await markAllNotificationsRead();
    if (!result.success) {
      // Revert on failure
      setNotifications(initialNotifications);
    }
    setIsMarkingAll(false);
  };

  const handleMarkRead = async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === notificationId ? { ...n, read: true } : n,
      ),
    );

    await markNotificationRead(notificationId);
  };

  const handleDelete = async (notificationId: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== notificationId));

    const result = await deleteNotification(notificationId);
    if (!result.success) {
      setNotifications(initialNotifications);
    }
  };

  if (notifications.length === 0) {
    return (
      <EmptyState
        icon={<IconBellRinging size={40} />}
        title="All caught up"
        description="When people interact with your posts or follow you, it'll show up here."
        actionLabel="Explore posts"
        actionHref="/explore"
      />
    );
  }

  return (
    <div className="grid gap-2">
      {/* Mark all as read button */}
      {hasUnread && (
        <div className="flex justify-end mb-2">
          <button
            onClick={handleMarkAllRead}
            disabled={isMarkingAll}
            className="flex items-center gap-1 px-3 py-1.5 text-sm font-bold rounded-full bg-neutral-200/70 dark:bg-neutral-50/10 hover:bg-neutral-300 dark:hover:bg-neutral-50/20 transition-all duration-300 ease-in-out disabled:opacity-50"
          >
            <IconChecks size={16} />
            Mark all as read
          </button>
        </div>
      )}

      {/* Notification items */}
      {notifications.map((notification) => {
        // A mention from an anonymous post comes from the placeholder; a
        // comment (or a mention in one) from it is the post's author.
        const fromAnonymous = isAnonymousAuthor(notification.actor_id);
        const actorName = fromAnonymous
          ? notification.comment_id
            ? ANONYMOUS_AUTHOR_LABEL
            : ANONYMOUS_LABEL
          : notification.actor?.username || "Someone";
        const link = getNotificationLink(notification);
        const isUnread = !notification.read;

        return (
          <div
            key={notification.id}
            className={`flex items-start gap-3 p-3 rounded-lg transition-all duration-300 ease-in-out ${
              isUnread
                ? "bg-primary/10 dark:bg-primary/20 font-semibold"
                : "bg-neutral-200/70 dark:bg-neutral-50/10"
            }`}
          >
            {/* Icon */}
            <div className="shrink-0 mt-1 opacity-60">
              {getNotificationIcon(notification.type, notification.reaction_key)}
            </div>

            {/* Actor avatar */}
            {notification.actor && !fromAnonymous && (
              <div className="shrink-0">
                <UserAvatar
                  username={notification.actor.username}
                  avatar_url={notification.actor.avatar_url || ""}
                  avatarSize="w-8 h-8"
                  textSize="text-sm"
                />
              </div>
            )}

            {/* Content */}
            <Link href={link} className="flex-grow min-w-0" onClick={() => {
              if (isUnread) handleMarkRead(notification.id);
            }}>
              <p className="text-sm">
                {getNotificationText(notification.type, actorName, notification.reaction_key)}
              </p>
              {notification.created_at && (
                <span className="text-xs opacity-50">
                  {timeAgo(notification.created_at)}
                </span>
              )}
            </Link>

            {/* Actions */}
            <div className="shrink-0 flex gap-1">
              {isUnread && (
                <button
                  onClick={() => handleMarkRead(notification.id)}
                  className="p-1 opacity-40 hover:opacity-100 transition-opacity"
                  title="Mark as read"
                  aria-label="Mark notification as read"
                >
                  <IconCheck size={16} />
                </button>
              )}
              <button
                onClick={() => handleDelete(notification.id)}
                className="p-1 opacity-40 hover:opacity-100 transition-opacity text-red-500"
                title="Delete"
                aria-label="Delete notification"
              >
                <IconTrash size={16} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
