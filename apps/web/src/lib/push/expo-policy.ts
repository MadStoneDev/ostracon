/**
 * Native pushes through Expo's push service (WEB-CHANGES #12): the message
 * shape, the Android channel, the "@handle · " prefix on shared devices, and
 * what to do with tickets and receipts. Import-free for `node --test`;
 * sending lives in src/lib/push/expo.ts.
 */

export const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
/** Expo takes up to 100 messages a request, and 1000 receipt ids. */
export const EXPO_SEND_CHUNK = 100;
export const EXPO_RECEIPT_CHUNK = 1000;
/** Expo's advice: fetch receipts 15 minutes or more after sending. */
export const RECEIPT_DELAY_MS = 15 * 60 * 1000;
/** Tickets whose receipt never came are given up after a day. */
export const RECEIPT_GIVE_UP_MS = 24 * 60 * 60 * 1000;

/** Categories as the outbox stores them (src/lib/push/push-policy.ts). */
export type NativeCategory =
  | "message"
  | "message_request"
  | "reply"
  | "reaction"
  | "follow"
  | "chapter"
  | "priority_report"
  | "post_status";

/** The app's Android channels (apps/mobile/src/lib/push.ts CHANNEL_FOR). */
export type ExpoChannel = "messages" | "activity" | "stories";

export const CHANNEL_FOR: Record<NativeCategory, ExpoChannel> = {
  message: "messages",
  message_request: "messages",
  reply: "activity",
  reaction: "activity",
  follow: "activity",
  chapter: "stories",
  priority_report: "activity",
  post_status: "activity",
};

/**
 * One push can carry several waiting items (the summary). Its category is
 * theirs when they agree, else "summary"; its channel is theirs when they
 * agree, else "activity". A top-priority report always counts as one.
 */
export function pushKind(categories: NativeCategory[]): { category: NativeCategory | "summary"; channelId: ExpoChannel } {
  if (categories.includes("priority_report")) return { category: "priority_report", channelId: "activity" };
  const unique = [...new Set(categories)];
  const channels = [...new Set(unique.map((c) => CHANNEL_FOR[c]))];
  return {
    category: unique.length === 1 ? unique[0] : "summary",
    channelId: channels.length === 1 ? channels[0] : "activity",
  };
}

/**
 * The title for one device. When the device is signed in to more than one
 * account (the same token is stored for other users), it starts with the
 * account: "@sal · New message". A bare "Ostracon" summary becomes "@sal".
 */
export function nativeTitle(title: string, username: string | null | undefined, sharedDevice: boolean): string {
  const clean = title || "Ostracon";
  if (!sharedDevice || !username) return clean.slice(0, 200);
  const handle = `@${username}`;
  return (clean === "Ostracon" ? handle : `${handle} · ${clean}`).slice(0, 200);
}

export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  data: { url: string; userId: string; category: string };
  sound: "default";
  channelId: ExpoChannel;
  threadId: string;
  priority: "high";
};

export function expoMessage(input: {
  token: string;
  userId: string;
  username: string | null | undefined;
  sharedDevice: boolean;
  payload: { title: string; body: string; url: string; tag: string };
  kind: { category: string; channelId: ExpoChannel };
}): ExpoMessage {
  return {
    to: input.token,
    title: nativeTitle(input.payload.title, input.username, input.sharedDevice),
    body: input.payload.body,
    data: { url: input.payload.url, userId: input.userId, category: input.kind.category },
    sound: "default",
    channelId: input.kind.channelId,
    threadId: input.payload.tag,
    priority: "high",
  };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** A ticket or receipt from Expo (only the fields we read). */
export type ExpoResult = {
  status?: string;
  id?: string;
  message?: string;
  details?: { error?: string };
};

export type ResultAction =
  | { kind: "ok" }
  | { kind: "drop_token" }
  | { kind: "log"; error: string };

/**
 * What a ticket or receipt means for us: DeviceNotRegistered drops the
 * token (the native version of the web's 404/410); MessageTooBig,
 * MessageRateExceeded, InvalidCredentials and anything else are logged.
 */
export function resultAction(result: ExpoResult | null | undefined): ResultAction {
  if (!result || result.status === "ok") return { kind: "ok" };
  const error = result.details?.error ?? result.message ?? "unknown";
  if (error === "DeviceNotRegistered") return { kind: "drop_token" };
  return { kind: "log", error };
}
