// Run with: npm test
// F.10: native pushes through Expo (WEB-CHANGES #12), from queuePushes()
// to Expo's API (fetch is stubbed), and the receipt check.
import "../register.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed } from "../helpers.mjs";

const { queuePushes } = await import("../../lib/push/dispatch.ts");
const { checkExpoReceipts } = await import("../../lib/push/expo.ts");

const PHONE = "ExponentPushToken[phone000000000000001]";
const TABLET = "ExponentPushToken[tablet00000000000002]";
const realFetch = globalThis.fetch;
let calls;
let answer;

beforeEach(() => {
  seed();
  calls = [];
  answer = (url, body) =>
    url.endsWith("/push/send")
      ? { data: body.map((_, i) => ({ status: "ok", id: `ticket-${calls.length}-${i}` })) }
      : { data: {} };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), body, headers: init.headers });
    return new Response(JSON.stringify(answer(String(url), body)), { status: 200 });
  };
  delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  fake.db.push_outbox = [];
  fake.db.push_tickets = [];
  fake.rpc.claim_push_slot = () => ({ data: true, error: null });
  fake.rpc.take_pending_pushes = ({ p_user_id }) => {
    const rows = fake.db.push_outbox.filter((r) => r.user_id === p_user_id && !r.sent_at);
    rows.forEach((r) => (r.sent_at = new Date().toISOString()));
    return { data: rows, error: null };
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.EXPO_ACCESS_TOKEN;
});

const message = (userId = ALICE) => ({
  userId,
  category: "message",
  title: "bob",
  body: "New message",
  url: "/messages/c1",
  tag: "conv:c1",
  actorId: BOB,
});

test("an iOS/Android token gets the push through Expo, with userId and the channel", async () => {
  process.env.EXPO_ACCESS_TOKEN = "expo-secret";
  fake.db.push_tokens = [{ user_id: ALICE, token: PHONE, platform: "ios" }];
  await queuePushes([message()]);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://exp.host/--/api/v2/push/send");
  assert.equal(calls[0].headers.Authorization, "Bearer expo-secret");
  assert.deepEqual(calls[0].body, [{
    to: PHONE,
    title: "bob",
    body: "New message",
    data: { url: "/messages/c1", userId: ALICE, category: "message" },
    sound: "default",
    channelId: "messages",
    threadId: "conv:c1",
    priority: "high",
  }]);
  assert.deepEqual(fake.db.push_tickets.map((t) => [t.ticket_id, t.user_id, t.token]), [["ticket-1-0", ALICE, PHONE]]);
});

test("a phone signed in to two accounts: each account's push starts with its @handle", async () => {
  fake.db.push_tokens = [
    { user_id: ALICE, token: PHONE, platform: "android" },
    { user_id: BOB, token: PHONE, platform: "android" },
    { user_id: ALICE, token: TABLET, platform: "ios" },
  ];
  await queuePushes([{ ...message(), actorId: undefined }]);
  const sent = calls[0].body;
  assert.equal(sent.find((m) => m.to === PHONE).title, "@alice · bob");
  assert.equal(sent.find((m) => m.to === TABLET).title, "bob", "a device with one account: no prefix");
  assert.ok(sent.every((m) => m.data.userId === ALICE));
});

test("the usual rules still apply: settings, blocks and no device", async () => {
  fake.db.push_tokens = [{ user_id: ALICE, token: PHONE, platform: "ios" }];
  fake.db.profile_private.find((p) => p.user_id === ALICE).settings = { push_notifications: { messages: false } };
  await queuePushes([message()]);
  assert.equal(calls.length, 0);

  fake.db.profile_private.find((p) => p.user_id === ALICE).settings = {};
  fake.db.blocked_users = [{ blocker_id: ALICE, blocked_id: BOB }];
  await queuePushes([message()]);
  assert.equal(calls.length, 0);
});

test("batching: the one-a-minute slot holds a push back for the summary", async () => {
  fake.db.push_tokens = [{ user_id: ALICE, token: PHONE, platform: "ios" }];
  fake.rpc.claim_push_slot = () => ({ data: false, error: null });
  await queuePushes([message()]);
  assert.equal(calls.length, 0);
  assert.equal(fake.db.push_outbox.filter((r) => !r.sent_at).length, 1, "waiting for /api/cron/push-flush");
});

test("no VAPID keys and no app installs: pushes stay queued, not lost", async () => {
  fake.db.push_tokens = [{ user_id: ALICE, token: JSON.stringify({ endpoint: "https://push.example/x" }), platform: "web" }];
  await queuePushes([message()]);
  assert.equal(calls.length, 0);
  assert.equal(fake.db.push_outbox.filter((r) => !r.sent_at).length, 1);
});

test("a DeviceNotRegistered ticket deletes that token straight away", async () => {
  fake.db.push_tokens = [{ user_id: ALICE, token: PHONE, platform: "ios" }, { user_id: BOB, token: PHONE, platform: "ios" }];
  answer = () => ({ data: [{ status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }] });
  await queuePushes([{ ...message(), actorId: undefined }]);
  assert.deepEqual(fake.db.push_tokens.map((t) => t.user_id), [BOB], "only this account's row for the token");
  assert.deepEqual(fake.db.push_tickets, []);
});

test("receipts: checked after 15 minutes; DeviceNotRegistered deletes the token, other errors are logged", async () => {
  const old = new Date(Date.now() - 20 * 60_000).toISOString();
  const fresh = new Date().toISOString();
  fake.db.push_tokens = [
    { user_id: ALICE, token: PHONE, platform: "ios" },
    { user_id: BOB, token: TABLET, platform: "android" },
  ];
  fake.db.push_tickets = [
    { ticket_id: "t-gone", user_id: ALICE, token: PHONE, created_at: old },
    { ticket_id: "t-big", user_id: BOB, token: TABLET, created_at: old },
    { ticket_id: "t-pending", user_id: BOB, token: TABLET, created_at: old },
    { ticket_id: "t-fresh", user_id: BOB, token: TABLET, created_at: fresh },
  ];
  answer = () => ({
    data: {
      "t-gone": { status: "error", details: { error: "DeviceNotRegistered" } },
      "t-big": { status: "error", details: { error: "MessageTooBig" } },
    },
  });
  const logged = [];
  const error = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  let result;
  try {
    result = await checkExpoReceipts();
  } finally {
    console.error = error;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://exp.host/--/api/v2/push/getReceipts");
  assert.deepEqual(calls[0].body.ids.sort(), ["t-big", "t-gone", "t-pending"]);
  assert.deepEqual(result, { checked: 2, dropped: 1, errors: 1 });
  assert.deepEqual(fake.db.push_tokens.map((t) => t.token), [TABLET]);
  assert.deepEqual(fake.db.push_tickets.map((t) => t.ticket_id).sort(), ["t-fresh", "t-pending"]);
  assert.ok(logged.some((l) => l.includes("MessageTooBig")));
});
