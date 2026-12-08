import webpush from "web-push";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  PUSH_GAP_SECONDS,
  type PushCategory,
  type PushPayload,
  type QueuedPush,
  addressPush,
  isMuteActive,
  summarisePushes,
  wantsPush,
} from "@/lib/push/push-policy";
import { sendExpoPushes } from "@/lib/push/expo";
import type { NativeCategory } from "@/lib/push/expo-policy";

/**
 * Push delivery: web push, and native pushes (iOS, Android) through Expo
 * (src/lib/push/expo.ts). Server only: uses the service role. Nothing here throws; failures are logged and never affect the action
 * that caused the push.
 *
 * Flow: queuePushes() drops anything the recipient doesn't want (their
 * settings, a muted conversation, a muted or blocked sender, no device),
 * writes the rest to push_outbox, then tries to deliver. A user gets at most
 * one push per PUSH_GAP_SECONDS (claim_push_slot, migration 005); the rest
 * wait, and /api/cron/push-flush sends everything waiting as one summary.
 * Top-priority staff pushes have their own slot.
 */

export type PushEvent = {
  userId: string;
  category: PushCategory;
  title: string;
  body?: string;
  /** On-site path, e.g. /post/<id>. */
  url: string;
  /** Same tag = same thread on the device; a newer push replaces it. */
  tag?: string;
  /** Queue this event for this user at most once. */
  dedupeKey?: string;
  /** For the muted-conversation check. */
  conversationId?: string;
  /** Who caused it: skipped if the recipient muted or blocked them. */
  actorId?: string;
};

/** Waiting pushes older than this are dropped instead of sent late. */
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
/** Sent rows are kept this long (dedupe window), then deleted. */
const KEEP_SENT_MS = 7 * 24 * 60 * 60 * 1000;

let vapidReady: boolean | null = null;
function configureVapid(): boolean {
  if (vapidReady !== null) return vapidReady;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    console.warn("[push] VAPID keys not set; pushes are queued but not sent");
    vapidReady = false;
    return false;
  }
  webpush.setVapidDetails(
    `mailto:${process.env.VAPID_EMAIL || "support@ostracon.app"}`,
    publicKey,
    privateKey,
  );
  vapidReady = true;
  return true;
}

type Admin = ReturnType<typeof createAdminClient>;

/** Queue pushes and deliver what can go now. Safe to call in after(). */
export async function queuePushes(events: PushEvent[]): Promise<void> {
  try {
    const wanted = events.filter((e) => e.userId && e.userId !== e.actorId);
    if (wanted.length === 0) return;
    const admin = createAdminClient();
    const kept = await filterWanted(admin, wanted);
    if (kept.length === 0) return;

    const rows = kept.map((e) => ({
      user_id: e.userId,
      category: e.category,
      title: e.title.slice(0, 200),
      body: (e.body ?? "").slice(0, 500),
      url: e.url,
      tag: e.tag ?? null,
      priority: e.category === "priority_report",
      dedupe_key: e.dedupeKey ?? null,
    }));
    const { error } = await admin
      .from("push_outbox")
      .upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true });
    if (error) {
      console.error("[push] queue failed:", error);
      return;
    }

    const byUser = new Map<string, boolean>();
    for (const row of rows) {
      byUser.set(row.user_id, (byUser.get(row.user_id) ?? false) || row.priority);
    }
    await Promise.all(
      [...byUser].map(([userId, priority]) => deliverIfDue(admin, userId, priority)),
    );
  } catch (error) {
    console.error("[push] queuePushes failed:", error);
  }
}

/**
 * Send everything still waiting (the batched remainder of bursts). Run every
 * minute by /api/cron/push-flush. Returns how many users were pushed.
 */
export async function flushPendingPushes(): Promise<{
  users: number;
  pushed: number;
  dropped: number;
}> {
  const admin = createAdminClient();
  const now = Date.now();

  // Late is worse than never for these: drop anything a day old.
  const { count: dropped } = await admin
    .from("push_outbox")
    .delete({ count: "exact" })
    .is("sent_at", null)
    .lt("created_at", new Date(now - STALE_AFTER_MS).toISOString());

  await admin
    .from("push_outbox")
    .delete()
    .lt("sent_at", new Date(now - KEEP_SENT_MS).toISOString());

  const { data: waiting, error } = await admin
    .from("push_outbox")
    .select("user_id, priority")
    .is("sent_at", null)
    .order("created_at", { ascending: true })
    .limit(5000);
  if (error) throw error;

  const byUser = new Map<string, boolean>();
  for (const row of waiting ?? []) {
    byUser.set(row.user_id, (byUser.get(row.user_id) ?? false) || row.priority);
  }

  let pushed = 0;
  for (const [userId, priority] of byUser) {
    if (await deliverIfDue(admin, userId, priority)) pushed++;
  }
  return { users: byUser.size, pushed, dropped: dropped ?? 0 };
}

/** Deliver a user's waiting pushes if their slot is free. True if sent. */
async function deliverIfDue(
  admin: Admin,
  userId: string,
  priority: boolean,
): Promise<boolean> {
  try {
    // Nothing to send with (no VAPID keys and no app installs): leave the
    // pushes queued rather than take them.
    const webReady = configureVapid();
    if (!webReady) {
      const { count } = await admin
        .from("push_tokens")
        .select("token", { count: "exact", head: true })
        .eq("user_id", userId)
        .in("platform", ["ios", "android"]);
      if (!count) return false;
    }
    const { data: claimed, error: claimError } = await admin.rpc("claim_push_slot", {
      p_user_id: userId,
      p_priority: priority,
      p_gap: `${PUSH_GAP_SECONDS} seconds`,
    });
    if (claimError) {
      console.error("[push] claim failed:", claimError);
      return false;
    }
    if (claimed !== true) return false;

    const { data: taken, error: takeError } = await admin.rpc(
      "take_pending_pushes",
      { p_user_id: userId },
    );
    if (takeError) {
      console.error("[push] take failed:", takeError);
      return false;
    }
    const items = (taken ?? []) as QueuedPush[];
    const payload = summarisePushes(items);
    if (!payload) return false;
    const [web, native] = await Promise.all([
      webReady ? sendToDevices(admin, userId, payload) : Promise.resolve(0),
      sendToNativeDevices(admin, userId, payload, items),
    ]);
    return web + native > 0;
  } catch (error) {
    console.error("[push] deliver failed:", error);
    return false;
  }
}

async function sendToDevices(
  admin: Admin,
  userId: string,
  payload: PushPayload,
): Promise<number> {
  const { data: tokens } = await admin
    .from("push_tokens")
    .select("token, platform")
    .eq("user_id", userId)
    .eq("platform", "web");
  if (!tokens || tokens.length === 0) return 0;

  // A browser signed in to several accounts holds one subscription, stored
  // once per account. There, each push names the account it's for.
  const tokenList = tokens.map((t) => t.token);
  const [{ data: sharedRows }, { data: profile }] = await Promise.all([
    admin
      .from("push_tokens")
      .select("token")
      .in("token", tokenList)
      .neq("user_id", userId),
    admin.from("profiles").select("username").eq("id", userId).maybeSingle(),
  ]);
  const shared = new Set((sharedRows ?? []).map((r) => r.token as string));
  const account = { id: userId, username: (profile?.username as string | null) ?? null };
  const bodyFor = (token: string) =>
    JSON.stringify(addressPush(payload, account, shared.has(token)));

  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    tokens.map(async ({ token }) => {
      try {
        await webpush.sendNotification(JSON.parse(token), bodyFor(token), { TTL: 3600 });
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          gone.push(token);
        } else {
          console.error("[push] send failed:", status ?? (error as Error).message);
        }
      }
    }),
  );
  if (gone.length > 0) {
    await admin
      .from("push_tokens")
      .delete()
      .eq("user_id", userId)
      .in("token", gone);
  }
  return sent;
}

/** The same payload to the user's iOS and Android devices, through Expo. */
async function sendToNativeDevices(
  admin: Admin,
  userId: string,
  payload: PushPayload,
  items: QueuedPush[],
): Promise<number> {
  const { data: tokens } = await admin
    .from("push_tokens")
    .select("token")
    .eq("user_id", userId)
    .in("platform", ["ios", "android"]);
  if (!tokens || tokens.length === 0) return 0;
  return sendExpoPushes(
    admin,
    userId,
    payload,
    tokens.map((t) => t.token as string),
    items.map((i) => i.category as NativeCategory),
  );
}

/**
 * Drop events the recipient doesn't want: their push settings, no device,
 * a muted conversation (muted_until NULL or in the future), or a sender they
 * muted or blocked.
 */
async function filterWanted(admin: Admin, events: PushEvent[]): Promise<PushEvent[]> {
  const userIds = [...new Set(events.map((e) => e.userId))];
  const actorIds = [...new Set(events.map((e) => e.actorId).filter(Boolean))] as string[];
  const conversationIds = [
    ...new Set(events.map((e) => e.conversationId).filter(Boolean)),
  ] as string[];

  const [settingsRes, tokensRes, mutedConvRes, mutedUsersRes, blockedRes] =
    await Promise.all([
      admin.from("profile_private").select("user_id, settings").in("user_id", userIds),
      admin.from("push_tokens").select("user_id").in("user_id", userIds),
      conversationIds.length
        ? admin
            .from("muted_conversations")
            .select("user_id, conversation_id, muted_until")
            .in("user_id", userIds)
            .in("conversation_id", conversationIds)
        : Promise.resolve({ data: [] as { user_id: string; conversation_id: string; muted_until: string | null }[] }),
      actorIds.length
        ? admin
            .from("muted_users")
            .select("muter_id, muted_id, muted_until")
            .in("muter_id", userIds)
            .in("muted_id", actorIds)
        : Promise.resolve({ data: [] as { muter_id: string; muted_id: string; muted_until: string | null }[] }),
      actorIds.length
        ? admin
            .from("blocked_users")
            .select("blocker_id, blocked_id")
            .in("blocker_id", userIds)
            .in("blocked_id", actorIds)
        : Promise.resolve({ data: [] as { blocker_id: string; blocked_id: string }[] }),
    ]);

  const settings = new Map(
    (settingsRes.data ?? []).map((r) => [r.user_id as string, r.settings as unknown]),
  );
  const hasDevice = new Set((tokensRes.data ?? []).map((r) => r.user_id as string));
  const now = new Date();
  const mutedConv = new Set(
    (mutedConvRes.data ?? [])
      .filter((r) => isMuteActive(r.muted_until, now))
      .map((r) => `${r.user_id}:${r.conversation_id}`),
  );
  const mutedActor = new Set(
    (mutedUsersRes.data ?? [])
      .filter((r) => isMuteActive(r.muted_until, now))
      .map((r) => `${r.muter_id}:${r.muted_id}`),
  );
  const blockedActor = new Set(
    (blockedRes.data ?? []).map((r) => `${r.blocker_id}:${r.blocked_id}`),
  );

  return events.filter((e) => {
    if (!hasDevice.has(e.userId)) return false;
    if (!wantsPush(settings.get(e.userId), e.category)) return false;
    if (e.conversationId && mutedConv.has(`${e.userId}:${e.conversationId}`)) return false;
    if (e.actorId && mutedActor.has(`${e.userId}:${e.actorId}`)) return false;
    if (e.actorId && blockedActor.has(`${e.userId}:${e.actorId}`)) return false;
    return true;
  });
}
