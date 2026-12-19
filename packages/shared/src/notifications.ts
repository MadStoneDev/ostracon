/**
 * Notifications (Notifications.dc.html): the filters, grouping of
 * reactions by post ("Priya and 4 others reacted to your post", with up to
 * three of the reactions used in the icon; F.34), the wording
 * and where each one links. Import-free for `node --test`; safe in the
 * browser. No emoji (DESIGN.md).
 */

export const NOTIFICATION_FILTERS = [
  { value: "all", label: "All" },
  { value: "mentions", label: "Replies & mentions" },
  { value: "stories", label: "Stories" },
] as const;

export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number]["value"];

export function isNotificationFilter(value: unknown): value is NotificationFilter {
  return NOTIFICATION_FILTERS.some((f) => f.value === value);
}

export type NotificationActor = {
  username: string;
  display_name?: string | null;
  avatar_url: string | null;
};

export type NotificationItem = {
  id: string;
  type: string;
  actor_id: string | null;
  fragment_id: string | null;
  comment_id: string | null;
  conversation_id?: string | null;
  reaction_key?: string | null;
  read: boolean | null;
  created_at: string | null;
  /** Filled in by the page: who did it (null for anonymous or unknown). */
  actor?: NotificationActor | null;
  /** The name to show: "@sal", "Anonymous", "Anonymous · author". */
  actorName?: string;
  /** The post it's about: its kind and a short excerpt. */
  post?: { postType: string | null; storyId: string | null; excerpt: string | null } | null;
  /** The comment it's about (replies, mentions): a short excerpt. */
  commentExcerpt?: string | null;
};

const MENTION_TYPES = new Set(["comment", "reply", "mention"]);

/** Which filters a notification shows under ("all" always). */
export function notificationMatches(n: NotificationItem, filter: NotificationFilter): boolean {
  if (filter === "all") return true;
  if (filter === "mentions") return MENTION_TYPES.has(n.type);
  // Stories: anything about a story chapter or a thread.
  return n.post?.postType === "story" || n.post?.postType === "thread" || !!n.post?.storyId;
}

/**
 * Notifications that group with others like them: every reaction to one
 * post, whichever reaction (F.34; "like" is the old name for one), and
 * likes on one comment.
 */
function groupKey(n: NotificationItem): string | null {
  if ((n.type === "reaction" || n.type === "like") && n.fragment_id) return `reaction:${n.fragment_id}`;
  if (n.type === "comment_reaction" && n.comment_id) return `comment_reaction:${n.comment_id}`;
  return null;
}

export type NotificationGroup = {
  /** The newest notification's id. */
  id: string;
  /** Every notification in the group (mark them all read together). */
  ids: string[];
  /** The newest one: its type, target and time stand for the group. */
  lead: NotificationItem;
  /** Distinct actors, newest first. */
  actors: { name: string; actor: NotificationActor | null }[];
  /**
   * Reactions to a post: up to three reaction keys used, most used first
   * (ties: the most recent first), counting each person's newest one. For
   * the icon (each app looks up the emoji with reactionByKey). Empty for
   * anything else.
   */
  reactions: string[];
  unread: boolean;
};

/** Up to `max` keys, most used first, ties in first-seen order (newest first). */
function topReactions(keys: readonly string[], max = 3): string[] {
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  const order = [...counts.keys()];
  return order
    .sort((a, b) => counts.get(b)! - counts.get(a)! || order.indexOf(a) - order.indexOf(b))
    .slice(0, max);
}

/**
 * Group reactions by post (and likes by comment), newest first. A group
 * sits where its newest notification is, and is unread if any of it is.
 */
export function groupNotifications(items: readonly NotificationItem[]): NotificationGroup[] {
  const sorted = [...items].sort(
    (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
  );
  const groups: NotificationGroup[] = [];
  const byKey = new Map<string, NotificationGroup>();
  const seenActors = new Map<NotificationGroup, Set<string>>();
  /** Per group, each person's newest reaction key. */
  const reactionKeys = new Map<NotificationGroup, string[]>();
  for (const n of sorted) {
    const name = n.actorName ?? (n.actor?.username ? `@${n.actor.username}` : "Someone");
    const key = groupKey(n);
    const existing = key ? byKey.get(key) : undefined;
    if (existing) {
      existing.ids.push(n.id);
      if (!n.read) existing.unread = true;
      const seen = seenActors.get(existing)!;
      const who = n.actor_id ?? name;
      if (!seen.has(who)) {
        seen.add(who);
        existing.actors.push({ name, actor: n.actor ?? null });
        if (n.type === "reaction" && n.reaction_key) reactionKeys.get(existing)?.push(n.reaction_key);
      }
      continue;
    }
    const group: NotificationGroup = {
      id: n.id,
      ids: [n.id],
      lead: n,
      actors: [{ name, actor: n.actor ?? null }],
      reactions: [],
      unread: !n.read,
    };
    groups.push(group);
    seenActors.set(group, new Set([n.actor_id ?? name]));
    reactionKeys.set(group, n.type === "reaction" && n.reaction_key ? [n.reaction_key] : []);
    if (key) byKey.set(key, group);
  }
  for (const g of groups) g.reactions = topReactions(reactionKeys.get(g) ?? []);
  return groups;
}

/** "Nora", "Nora and Juno", "Nora and 11 others". */
export function actorsLine(names: readonly string[]): string {
  if (names.length === 0) return "Someone";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} others`;
}

/**
 * What happened, after the actor: "reacted to your post". Reactions are
 * grouped by post (F.34), so the line never names one: the emoji used show
 * in the icon (NotificationGroup.reactions).
 */
export function notificationAction(type: string): string {
  switch (type) {
    case "comment":
      return "commented on your post";
    case "reply":
      return "replied to your comment";
    case "reaction":
    case "like":
      return "reacted to your post";
    case "comment_reaction":
      return "liked your comment";
    case "follow":
      return "started following you";
    case "mention":
      return "mentioned you";
    case "repost":
      return "reposted your post";
    case "quote":
      return "quoted your post";
    case "message":
      return "sent you a message";
    case "community_invite":
      return "invited you to a community";
    default:
      return "";
  }
}

/**
 * A scheduled quote post whose original went away before it went live: the
 * cron moved it back to drafts (F.31). The same words are the push, which
 * never carries the post's text.
 */
export const SCHEDULED_UNPUBLISHED_TEXT =
  "Your scheduled post wasn't published because the post it quotes is no longer available";

/** The same, when the writer can't post in its community any more (F.35). */
export const SCHEDULED_UNPUBLISHED_COMMUNITY_TEXT =
  "Your scheduled post wasn't published because you can't post in its community any more";

/** The same, when it has crisis wording its writer wasn't asked about (F.36). */
export const SCHEDULED_UNPUBLISHED_SENSITIVE_TEXT =
  "Your scheduled post wasn't published yet: check whether it should be marked sensitive";

/** Its community was deleted, so it's back in drafts, however far off its time was (G.1). */
export const SCHEDULED_COMMUNITY_DELETED_TEXT =
  "Your scheduled post is back in your drafts because its community was deleted";

/** Notifications from the site, not a person: the whole line. */
export function systemNotificationText(type: string): string | null {
  switch (type) {
    case "scheduled_unpublished":
      return SCHEDULED_UNPUBLISHED_TEXT;
    case "scheduled_unpublished_community":
      return SCHEDULED_UNPUBLISHED_COMMUNITY_TEXT;
    case "scheduled_unpublished_sensitive":
      return SCHEDULED_UNPUBLISHED_SENSITIVE_TEXT;
    case "scheduled_community_deleted":
      return SCHEDULED_COMMUNITY_DELETED_TEXT;
    case "appeal_approved":
      return "Your appeal was approved";
    case "appeal_rejected":
      return "Your appeal has been reviewed";
    case "community_join_approved":
      return "Your request to join a community was approved";
    case "community_join_rejected":
      return "Your request to join a community was declined";
    case "moderation_action":
      return "A moderator took action on your content";
    case "age_warning":
      return "We need to check your age";
    default:
      return null;
  }
}

/** Where a notification goes. */
export function notificationHref(n: NotificationItem): string {
  switch (n.type) {
    case "follow":
      return n.actor?.username ? `/profile/${n.actor.username}` : "/notifications";
    case "message":
      return n.conversation_id ? `/messages/${n.conversation_id}` : "/messages";
    case "appeal_approved":
    case "appeal_rejected":
    case "moderation_action":
    case "age_warning":
      return "/appeal";
    case "community_join_approved":
    case "community_join_rejected":
    case "community_invite":
      return "/connect";
    case "scheduled_unpublished":
    case "scheduled_unpublished_community":
    case "scheduled_unpublished_sensitive":
    case "scheduled_community_deleted":
      // Back in drafts: open it to edit (the app opens the draft).
      return n.fragment_id ? `/post/${n.fragment_id}/edit` : "/notifications";
  }
  if (n.fragment_id) {
    return n.comment_id ? `/post/${n.fragment_id}#comment-${n.comment_id}` : `/post/${n.fragment_id}`;
  }
  return "/notifications";
}

/** The short time: "now", "12m", "1h", "Yesterday", "Mon", "3 Dec". */
export function notificationTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  const seconds = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (Number.isNaN(seconds)) return "";
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days <= 0) return `${Math.floor(seconds / 3600)}h`;
  if (days === 1) return "Yesterday";
  if (days < 7) return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  return `${d.getDate()} ${month}`;
}

/** A quoted excerpt: plain text, trimmed to about `max` characters on a word. */
export function excerpt(text: string | null | undefined, max = 60): string | null {
  const plain = (text ?? "").replace(/\s+/g, " ").trim();
  if (!plain) return null;
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The icon in a notification's circle (each app maps the name to its Tabler icon; reactions use the reaction's own icon). */
export type NotificationIconName = "message" | "at" | "user-plus" | "mail" | "repeat" | "quote" | "users" | "shield-check" | "heart";

export function notificationIconName(type: string): NotificationIconName {
  switch (type) {
    case "comment":
    case "reply":
      return "message";
    case "mention":
      return "at";
    case "follow":
      return "user-plus";
    case "message":
      return "mail";
    case "repost":
      return "repeat";
    case "quote":
    case "scheduled_unpublished":
      return "quote";
    case "community_invite":
    case "community_join_approved":
    case "community_join_rejected":
    case "scheduled_unpublished_community":
    case "scheduled_community_deleted":
      return "users";
    case "appeal_approved":
    case "appeal_rejected":
    case "moderation_action":
    case "age_warning":
    case "scheduled_unpublished_sensitive":
      return "shield-check";
    default:
      return "heart";
  }
}

/** The empty list's heading, by filter. */
export function notificationsEmptyTitle(filter: NotificationFilter): string {
  return filter === "all" ? "Nothing yet" : filter === "mentions" ? "No replies or mentions yet" : "Nothing about stories yet";
}

export const NOTIFICATIONS_EMPTY_BODY = "When people react, reply, follow you or message you, it shows up here.";
