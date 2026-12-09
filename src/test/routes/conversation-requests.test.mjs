// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, cookieAs, exhaust, req, params, json } from "../helpers.mjs";

const accept = await import("../../app/api/conversations/[id]/accept/route.ts");
const decline = await import("../../app/api/conversations/[id]/decline/route.ts");
const mute = await import("../../app/api/conversations/[id]/mute/route.ts");
const actions = await import("../../actions/conversation-actions.ts");
const muteActions = await import("../../actions/conversation-mute-actions.ts");

const CAROL = "ca301000-0000-4000-8000-000000000007";
/** Bob's message request to Alice. */
const REQUEST = "c0de0000-0000-4000-8000-000000000001";
/** Bob's group; Alice's invite is pending, Sam (suspended) is in it. */
const GROUP = "c0de0000-0000-4000-8000-000000000002";
/** Bob and Carol's chat: not Alice's. */
const OTHERS = "c0de0000-0000-4000-8000-000000000003";
/** Alice and Bob's accepted chat. */
const CHAT = "c0de0000-0000-4000-8000-000000000004";

beforeEach(() => {
  seed();
  fake.db.profiles.push({ id: CAROL, username: "carol", account_status: "active", suspended_until: null });
  fake.db.conversations = [
    { id: REQUEST, initiated_by: BOB, is_group: false, is_accepted: false, title: null },
    { id: GROUP, initiated_by: BOB, is_group: true, is_accepted: true, title: "Night shift" },
    { id: OTHERS, initiated_by: BOB, is_group: false, is_accepted: false, title: null },
    { id: CHAT, initiated_by: ALICE, is_group: false, is_accepted: true, title: null },
  ];
  fake.db.conversation_participants = [
    { conversation_id: REQUEST, user_id: BOB, status: "accepted" },
    { conversation_id: REQUEST, user_id: ALICE, status: "accepted" },
    { conversation_id: GROUP, user_id: BOB, status: "accepted" },
    { conversation_id: GROUP, user_id: ALICE, status: "pending" },
    { conversation_id: GROUP, user_id: SAM, status: "accepted" },
    { conversation_id: OTHERS, user_id: BOB, status: "accepted" },
    { conversation_id: OTHERS, user_id: CAROL, status: "accepted" },
    { conversation_id: CHAT, user_id: ALICE, status: "accepted" },
    { conversation_id: CHAT, user_id: BOB, status: "accepted" },
  ];
  fake.db.muted_conversations = [];
});

const post = (route, id, opts) => route.POST(req("POST", `/api/conversations/${id}/x`, opts), params({ id }));
const putMute = (id, opts) => mute.PUT(req("PUT", `/api/conversations/${id}/mute`, opts), params({ id }));
const delMute = (id, opts) => mute.DELETE(req("DELETE", `/api/conversations/${id}/mute`, opts), params({ id }));
const conv = (id) => fake.db.conversations.find((c) => c.id === id);
const part = (id, uid) => fake.db.conversation_participants.find((p) => p.conversation_id === id && p.user_id === uid);

test("signed out: 401, nothing changes", async () => {
  assert.equal((await post(accept, REQUEST, {})).status, 401);
  assert.equal((await post(decline, REQUEST, {})).status, 401);
  assert.equal((await putMute(CHAT, {})).status, 401);
  assert.equal((await delMute(CHAT, {})).status, 401);
  assert.equal((await post(accept, REQUEST, { as: "bearer:nobody" })).status, 401);
  assert.equal(conv(REQUEST).is_accepted, false);
  assert.deepEqual(fake.db.muted_conversations, []);
});

test("Bearer: accept a message request (again is fine); no notification", async () => {
  let res = await post(accept, REQUEST, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { accepted: true, group: false });
  assert.equal(conv(REQUEST).is_accepted, true);

  res = await post(accept, REQUEST, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(fake.rpcCalls.filter((c) => c.name === "create_notification"), []);
  assert.deepEqual(fake.pushes, []);
});

test("cookie: accept a group invite", async () => {
  cookieAs(ALICE);
  const res = await post(accept, GROUP, {});
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { accepted: true, group: true });
  assert.equal(part(GROUP, ALICE).status, "accepted");
  assert.equal(part(GROUP, BOB).status, "accepted");
});

test("Bearer: decline a message request deletes it", async () => {
  const res = await post(decline, REQUEST, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { declined: true, group: false });
  assert.equal(conv(REQUEST), undefined);
  // Declined: it's gone, so again is 404.
  fake.db.conversation_participants = fake.db.conversation_participants.filter((p) => p.conversation_id !== REQUEST);
  assert.equal((await post(decline, REQUEST, { as: "bearer:alice" })).status, 404);
});

test("cookie: decline a group invite leaves the group, which carries on", async () => {
  cookieAs(ALICE);
  const res = await post(decline, GROUP, {});
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { declined: true, group: true });
  assert.equal(part(GROUP, ALICE), undefined);
  assert.ok(conv(GROUP));
  assert.ok(part(GROUP, BOB));
});

test("the sender can't accept or decline their own request; a chat isn't a request", async () => {
  assert.equal((await post(accept, REQUEST, { as: "bearer:bob" })).status, 403);
  assert.equal((await post(decline, REQUEST, { as: "bearer:bob" })).status, 403);
  assert.equal(conv(REQUEST).is_accepted, false);
  assert.equal((await post(decline, CHAT, { as: "bearer:alice" })).status, 400);
  assert.ok(conv(CHAT));
});

test("someone else's conversation: 404, and nothing of theirs changes", async () => {
  fake.db.muted_conversations = [{ user_id: BOB, conversation_id: OTHERS, muted_until: null }];
  assert.equal((await post(accept, OTHERS, { as: "bearer:alice" })).status, 404);
  assert.equal((await post(decline, OTHERS, { as: "bearer:alice" })).status, 404);
  assert.equal((await putMute(OTHERS, { as: "bearer:alice" })).status, 404);
  cookieAs(ALICE);
  assert.equal((await post(accept, OTHERS, {})).status, 404);
  assert.equal(conv(OTHERS).is_accepted, false);
  // Unmuting removes only your own mute.
  assert.equal((await delMute(OTHERS, { as: "bearer:alice" })).status, 200);
  assert.deepEqual(fake.db.muted_conversations, [{ user_id: BOB, conversation_id: OTHERS, muted_until: null }]);
  assert.equal((await post(accept, "not-a-uuid", { as: "bearer:alice" })).status, 404);
});

test("suspended: 403 on all four", async () => {
  assert.equal((await post(accept, GROUP, { as: "bearer:sam" })).status, 403);
  assert.equal((await post(decline, GROUP, { as: "bearer:sam" })).status, 403);
  assert.equal((await putMute(GROUP, { as: "bearer:sam" })).status, 403);
  assert.equal((await delMute(GROUP, { as: "bearer:sam" })).status, 403);
  cookieAs(SAM);
  assert.equal((await putMute(GROUP, {})).status, 403);
  assert.ok(part(GROUP, SAM));
  assert.deepEqual(fake.db.muted_conversations, []);
});

test("Bearer: mute for some hours, mute again for good, unmute", async () => {
  let res = await putMute(CHAT, { as: "bearer:alice", body: { hours: 8 } });
  assert.equal(res.status, 200);
  let body = await json(res);
  assert.equal(body.muted, true);
  assert.ok(Math.abs(Date.parse(body.mutedUntil) - (Date.now() + 8 * 3600e3)) < 60e3);

  res = await putMute(CHAT, { as: "bearer:alice" });
  assert.deepEqual(await json(res), { muted: true, mutedUntil: null });
  assert.deepEqual(fake.db.muted_conversations, [{ user_id: ALICE, conversation_id: CHAT, muted_until: null }]);

  res = await delMute(CHAT, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { muted: false });
  assert.deepEqual(fake.db.muted_conversations, []);
  assert.equal((await delMute(CHAT, { as: "bearer:alice" })).status, 200, "unmuting again is fine");
});

test("cookie: mute and unmute", async () => {
  cookieAs(ALICE);
  assert.equal((await putMute(CHAT, {})).status, 200);
  assert.equal(fake.db.muted_conversations.length, 1);
  assert.equal((await delMute(CHAT, {})).status, 200);
  assert.deepEqual(fake.db.muted_conversations, []);
});

test("mute: bad hours 400, a body that isn't JSON 415", async () => {
  assert.equal((await putMute(CHAT, { as: "bearer:alice", body: { hours: "8" } })).status, 400);
  assert.equal((await putMute(CHAT, { as: "bearer:alice", body: { hours: 0 } })).status, 400);
  assert.equal((await putMute(CHAT, { as: "bearer:alice", body: { hours: 9000 } })).status, 400);
  assert.equal((await putMute(CHAT, { as: "bearer:alice", raw: "hours=8", headers: { "content-type": "text/plain" } })).status, 415);
  assert.deepEqual(fake.db.muted_conversations, []);
});

test("rate limit: 429, and 503 when Valkey is down", async () => {
  exhaust("ratelimit:write", ALICE, 20);
  assert.equal((await post(accept, REQUEST, { as: "bearer:alice" })).status, 429);
  assert.equal((await putMute(CHAT, { as: "bearer:alice" })).status, 429);
  fake.redis.down = true;
  assert.equal((await post(decline, GROUP, { as: "bearer:bob" })).status, 503);
  assert.equal(conv(REQUEST).is_accepted, false);
});

test("the web's actions run the same code", async () => {
  cookieAs(BOB);
  assert.deepEqual(await actions.acceptMessageRequest(REQUEST), {
    success: false,
    error: "The sender can't accept their own request",
  });
  cookieAs(ALICE);
  assert.deepEqual(await actions.acceptMessageRequest(OTHERS), { success: false, error: "Conversation not found" });
  assert.deepEqual(await actions.acceptMessageRequest(REQUEST), { success: true });
  assert.equal(conv(REQUEST).is_accepted, true);
  assert.deepEqual(await actions.declineMessageRequest(GROUP), { success: true });
  assert.equal(part(GROUP, ALICE), undefined);
  assert.deepEqual(await muteActions.muteConversation(CHAT, 2), { success: true });
  assert.equal(fake.db.muted_conversations.length, 1);
  assert.deepEqual(await muteActions.unmuteConversation(CHAT), { success: true });
  assert.deepEqual(fake.db.muted_conversations, []);
});
