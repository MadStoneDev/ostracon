import { createAdminClient } from "@/utils/supabase/admin";
import {
  EXPO_RECEIPT_CHUNK,
  EXPO_RECEIPTS_URL,
  EXPO_SEND_CHUNK,
  EXPO_SEND_URL,
  RECEIPT_DELAY_MS,
  RECEIPT_GIVE_UP_MS,
  chunk,
  expoMessage,
  pushKind,
  resultAction,
  type ExpoResult,
  type NativeCategory,
} from "@/lib/push/expo-policy";

/**
 * Native pushes (iOS and Android) through Expo's push service. Server only.
 * Called by src/lib/push/dispatch.ts after its checks (settings, mutes,
 * blocks, the one-a-minute slot and batching), with the summarised payload,
 * so a push here says no more than the web's: never message or post text.
 * Nothing here throws.
 *
 * EXPO_ACCESS_TOKEN is sent when set (needed once "Enhanced security for
 * push notifications" is on in the Expo project).
 */

type Admin = ReturnType<typeof createAdminClient>;
type Payload = { title: string; body: string; url: string; tag: string };

function headers(): HeadersInit {
  const h: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  const token = process.env.EXPO_ACCESS_TOKEN;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function postJson(url: string, body: unknown): Promise<unknown | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: headers(), body: JSON.stringify(body) });
    if (!res.ok) {
      console.error(`[push:expo] ${url} answered ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (error) {
    console.error("[push:expo] request failed:", (error as Error).message);
    return null;
  }
}

async function dropTokens(admin: Admin, rows: { userId: string; token: string }[]) {
  for (const { userId, token } of rows) {
    const { error } = await admin.from("push_tokens").delete().eq("user_id", userId).eq("token", token);
    if (error) console.error("[push:expo] dropping a token failed:", error.message);
  }
}

/**
 * Send one user's payload to their iOS and Android devices. Returns how many
 * Expo accepted. Ticket ids are kept for the receipt check.
 */
export async function sendExpoPushes(
  admin: Admin,
  userId: string,
  payload: Payload,
  tokens: string[],
  categories: NativeCategory[],
): Promise<number> {
  if (tokens.length === 0) return 0;

  // A phone signed in to several accounts stores its token once per account.
  const [{ data: sharedRows }, { data: profile }] = await Promise.all([
    admin.from("push_tokens").select("token").in("token", tokens).neq("user_id", userId),
    admin.from("profiles").select("username").eq("id", userId).maybeSingle(),
  ]);
  const shared = new Set((sharedRows ?? []).map((r) => r.token as string));
  const username = (profile as { username?: string | null } | null)?.username ?? null;
  const kind = pushKind(categories);

  let accepted = 0;
  const tickets: { ticket_id: string; user_id: string; token: string }[] = [];
  const gone: { userId: string; token: string }[] = [];

  for (const batch of chunk(tokens, EXPO_SEND_CHUNK)) {
    const messages = batch.map((token) =>
      expoMessage({ token, userId, username, sharedDevice: shared.has(token), payload, kind }),
    );
    const res = (await postJson(EXPO_SEND_URL, messages)) as { data?: ExpoResult[]; errors?: unknown } | null;
    if (!res) continue;
    if (!Array.isArray(res.data)) {
      console.error("[push:expo] send refused:", JSON.stringify(res.errors ?? res).slice(0, 500));
      continue;
    }
    res.data.forEach((ticket, i) => {
      const token = batch[i];
      const action = resultAction(ticket);
      if (action.kind === "ok") {
        accepted++;
        if (ticket.id) tickets.push({ ticket_id: ticket.id, user_id: userId, token });
      } else if (action.kind === "drop_token") {
        gone.push({ userId, token });
      } else {
        console.error(`[push:expo] not sent: ${action.error}`);
      }
    });
  }

  if (tickets.length > 0) {
    const { error } = await admin.from("push_tickets").insert(tickets);
    if (error) console.error("[push:expo] keeping tickets failed:", error.message);
  }
  if (gone.length > 0) await dropTokens(admin, gone);
  return accepted;
}

/**
 * The receipt check, run by the push-flush cron: tickets 15 minutes old or
 * more. DeviceNotRegistered deletes the token; MessageTooBig,
 * MessageRateExceeded, InvalidCredentials and other errors are logged.
 * Tickets without a receipt after a day are given up.
 */
export async function checkExpoReceipts(now = Date.now()): Promise<{ checked: number; dropped: number; errors: number }> {
  const admin = createAdminClient();
  await admin
    .from("push_tickets")
    .delete()
    .lt("created_at", new Date(now - RECEIPT_GIVE_UP_MS).toISOString());

  const { data: due, error } = await admin
    .from("push_tickets")
    .select("ticket_id, user_id, token")
    .lte("created_at", new Date(now - RECEIPT_DELAY_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(5000);
  if (error) {
    console.error("[push:expo] reading tickets failed:", error.message);
    return { checked: 0, dropped: 0, errors: 0 };
  }

  let checked = 0;
  let errors = 0;
  const gone: { userId: string; token: string }[] = [];
  for (const batch of chunk((due ?? []) as { ticket_id: string; user_id: string; token: string }[], EXPO_RECEIPT_CHUNK)) {
    const res = (await postJson(EXPO_RECEIPTS_URL, { ids: batch.map((t) => t.ticket_id) })) as {
      data?: Record<string, ExpoResult>;
    } | null;
    if (!res?.data) continue;
    const done: string[] = [];
    for (const ticket of batch) {
      const receipt = res.data[ticket.ticket_id];
      if (!receipt) continue; // not ready yet: try again next run
      done.push(ticket.ticket_id);
      checked++;
      const action = resultAction(receipt);
      if (action.kind === "drop_token") gone.push({ userId: ticket.user_id, token: ticket.token });
      else if (action.kind === "log") {
        errors++;
        console.error(`[push:expo] receipt error: ${action.error}`);
      }
    }
    if (done.length > 0) await admin.from("push_tickets").delete().in("ticket_id", done);
  }
  if (gone.length > 0) await dropTokens(admin, gone);
  return { checked, dropped: gone.length, errors };
}
