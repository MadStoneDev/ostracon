/**
 * Native push, the parts without a device: what a push's data means, which
 * accounts need the device's token registered or removed, and the Android
 * channels. Pure. The server's side: api.md › Push › Delivery.
 */

export type PushPlatform = "ios" | "android";

/**
 * Data the server puts on each native push:
 * `{ url, userId, category }`, with `channelId` beside it on Android.
 */
export type PushData = {
  /** The account the push is for (one device can hold up to 5). */
  userId: string | null;
  /** On-site path, as the web push's url. */
  url: string;
  category: string | null;
};

const UUID = /^[0-9a-f-]{36}$/i;

export function parsePushData(data: unknown): PushData | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const url = typeof d.url === "string" && d.url.startsWith("/") ? d.url : null;
  if (!url) return null;
  const userId = typeof d.userId === "string" && UUID.test(d.userId) ? d.userId : null;
  return { userId, url, category: typeof d.category === "string" ? d.category : null };
}

export type TapAction =
  | { kind: "open"; url: string }
  | { kind: "switch"; userId: string; url: string }
  /** For an account no longer signed in here: open the app, nothing else. */
  | { kind: "ignore" };

/** What tapping a push does, given who's signed in. */
export function tapAction(data: PushData | null, currentId: string | null, signedIn: readonly string[]): TapAction {
  if (!data) return { kind: "ignore" };
  if (!data.userId || data.userId === currentId) return { kind: "open", url: data.url };
  if (signedIn.includes(data.userId)) return { kind: "switch", userId: data.userId, url: data.url };
  return { kind: "ignore" };
}

/**
 * Which accounts to (re)register and which to remove. Registering is
 * repeated for every signed-in account each launch (it refreshes
 * last_used_at); removal is for accounts registered before but gone now,
 * or for all when the device token changed.
 */
export function registrationPlan(
  signedIn: readonly string[],
  previous: { token: string | null; userIds: readonly string[] },
  token: string,
): { register: string[]; unregister: { token: string; userId: string }[] } {
  const unregister: { token: string; userId: string }[] = [];
  if (previous.token && previous.token !== token) {
    for (const userId of previous.userIds) unregister.push({ token: previous.token, userId });
  } else if (previous.token) {
    for (const userId of previous.userIds) if (!signedIn.includes(userId)) unregister.push({ token: previous.token, userId });
  }
  return { register: [...new Set(signedIn)], unregister };
}

export function parseRegistered(raw: string | null): { token: string | null; userIds: string[] } {
  try {
    const v = JSON.parse(raw ?? "null") as { token?: unknown; userIds?: unknown } | null;
    return {
      token: typeof v?.token === "string" ? v.token : null,
      userIds: Array.isArray(v?.userIds) ? v.userIds.filter((x): x is string => typeof x === "string") : [],
    };
  } catch {
    return { token: null, userIds: [] };
  }
}

/**
 * Android channels. The server sets `channelId` on each push to one of
 * these ids (api.md › Delivery); a push for a channel the app didn't
 * create falls back to Android's default, so the ids must match.
 */
export const ANDROID_CHANNELS = [
  { id: "messages", name: "Messages", description: "New messages and message requests" },
  { id: "activity", name: "Replies, reactions and follows", description: "Replies, comments, reactions and new followers" },
  { id: "stories", name: "Stories you follow", description: "New chapters" },
] as const;

export type ChannelId = (typeof ANDROID_CHANNELS)[number]["id"];

/** The server's channel for each push category (a mixed batch, `summary`, is `activity`). */
export const CHANNEL_FOR: Record<string, ChannelId> = {
  message: "messages",
  message_request: "messages",
  reply: "activity",
  reaction: "activity",
  follow: "activity",
  priority_report: "activity",
  post_status: "activity",
  summary: "activity",
  chapter: "stories",
};

/** The channel a push category lands in. */
export function channelFor(category: string | null): ChannelId {
  return (category && CHANNEL_FOR[category]) || "activity";
}

/** The app icon badge: unread notifications and chats for the account on screen. */
export function badgeCount(unread: { notifications: number; messages: number }): number {
  return Math.max(0, Math.min(999, (unread.notifications || 0) + (unread.messages || 0)));
}
