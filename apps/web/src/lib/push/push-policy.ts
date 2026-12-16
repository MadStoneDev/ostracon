/**
 * Which pushes a user wants, and how a burst becomes one notification.
 * Import-free for `node --test`. Sending lives in src/lib/push/dispatch.ts.
 */

export type PushCategory =
  | "message"
  | "message_request"
  | "reply"
  | "reaction"
  | "follow"
  | "chapter"
  | "priority_report"
  | "post_status";

/**
 * The settings.push_notifications switch each category obeys. "post_status"
 * (a scheduled post that wasn't published, F.31) is about the writer's own
 * post: no switch turns it off ("account" is never set, so it's always on).
 */
export const PUSH_SETTING_FOR: Record<PushCategory, string> = {
  message: "messages",
  message_request: "messages",
  reply: "replies",
  reaction: "reactions",
  follow: "follows",
  chapter: "stories",
  priority_report: "priority_reports",
  post_status: "account",
};

/** Seconds between pushes to one user; anything sooner waits to be batched. */
export const PUSH_GAP_SECONDS = 60;

/**
 * Does the user want this kind of push? `settings` is their stored settings
 * object (profile_private.settings), possibly missing or from before a switch
 * existed: a switch that isn't set counts as on, like the defaults.
 */
export function wantsPush(settings: unknown, category: PushCategory): boolean {
  if (!settings || typeof settings !== "object") return true;
  const push = (settings as { push_notifications?: unknown }).push_notifications;
  if (!push || typeof push !== "object") return true;
  const value = (push as Record<string, unknown>)[PUSH_SETTING_FOR[category]];
  return value !== false;
}

/** Is a mute (muted_until NULL = for ever) still in force at `now`? */
export function isMuteActive(
  mutedUntil: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (mutedUntil === null || mutedUntil === undefined) return true;
  const until = new Date(mutedUntil);
  return Number.isNaN(until.getTime()) ? true : until > now;
}

export type QueuedPush = {
  category: PushCategory;
  title: string;
  body: string;
  url: string;
  tag: string | null;
  priority: boolean;
};

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  /**
   * Set when the device holds more than one signed-in account: the user id
   * the push is for. Tapping it switches to that account first (public/sw.js
   * opens /switch).
   */
  account?: string;
};

const NOUNS: Record<PushCategory, [string, string]> = {
  message: ["new message", "new messages"],
  message_request: ["message request", "message requests"],
  reply: ["reply to your posts", "replies to your posts"],
  reaction: ["reaction to your posts", "reactions to your posts"],
  follow: ["new follower", "new followers"],
  chapter: ["new chapter", "new chapters"],
  priority_report: ["top-priority report", "top-priority reports"],
  post_status: ["update about your posts", "updates about your posts"],
};

const ORDER: PushCategory[] = [
  "priority_report",
  "message",
  "message_request",
  "reply",
  "reaction",
  "follow",
  "chapter",
  "post_status",
];

function landingFor(categories: Set<PushCategory>): string {
  if (categories.size === 1) {
    const [only] = categories;
    if (only === "message" || only === "message_request") return "/messages";
    if (only === "priority_report") return "/admin/reports";
  }
  if (
    categories.size === 2 &&
    categories.has("message") &&
    categories.has("message_request")
  ) {
    return "/messages";
  }
  return "/notifications";
}

/**
 * One notification for everything waiting for a user. A single item is sent
 * as is. Several items from one place (same tag) show the latest with a
 * count; otherwise a summary ("3 new messages, 1 new follower"). A
 * top-priority report always leads.
 */
export function summarisePushes(items: QueuedPush[]): PushPayload | null {
  if (items.length === 0) return null;

  const priority = items.filter((i) => i.priority);
  const latest = items[items.length - 1];

  if (items.length === 1) {
    return {
      title: latest.title,
      body: latest.body,
      url: latest.url,
      tag: latest.tag ?? latest.category,
    };
  }

  if (priority.length > 0) {
    const lead = priority[priority.length - 1];
    const others = items.length - 1;
    return {
      title: lead.title,
      body: `${lead.body}${lead.body ? " " : ""}(+${others} more)`,
      url: lead.url,
      tag: "priority",
    };
  }

  const tags = new Set(items.map((i) => i.tag));
  if (tags.size === 1 && latest.tag) {
    return {
      title: latest.title,
      body: `${latest.body}${latest.body ? " " : ""}(${items.length} new)`,
      url: latest.url,
      tag: latest.tag,
    };
  }

  const counts = new Map<PushCategory, number>();
  for (const item of items) {
    counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  }
  const parts = ORDER.filter((c) => counts.has(c)).map((c) => {
    const n = counts.get(c)!;
    return `${n} ${NOUNS[c][n === 1 ? 0 : 1]}`;
  });

  return {
    title: "Ostracon",
    body: parts.join(", "),
    url: landingFor(new Set(counts.keys())),
    tag: "summary",
  };
}

/** Keep push text short and on one line. */
export function clip(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** Where a tap on a push for `account` goes: switch first, then `url`. */
export function switchPath(account: string, url: string): string {
  return `/switch?to=${encodeURIComponent(account)}&next=${encodeURIComponent(url)}`;
}

/**
 * Address a push to one of several accounts on the same device: the title
 * starts with the account ("@quietharbour · Nora replied to you"), the tag is
 * kept apart from the other accounts' pushes, and `account` lets a tap switch
 * to it. With a single account on the device the payload is unchanged.
 */
export function addressPush(
  payload: PushPayload,
  account: { id: string; username: string | null | undefined },
  sharedDevice: boolean,
): PushPayload {
  if (!sharedDevice) return payload;
  const handle = account.username ? `@${account.username}` : null;
  const title = !handle
    ? payload.title
    : payload.title === "Ostracon" || !payload.title
      ? handle
      : `${handle} · ${payload.title}`;
  return {
    ...payload,
    title: title.slice(0, 200),
    tag: `${account.id}:${payload.tag}`,
    account: account.id,
  };
}
