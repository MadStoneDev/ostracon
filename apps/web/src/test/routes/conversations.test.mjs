// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, cookieAs, exhaust, req, json, settled } from "../helpers.mjs";

const route = await import("../../app/api/conversations/route.ts");
const post = (body, opts = {}) => route.POST(req("POST", "/api/conversations", { body, ...opts }));
const CAROL = "ca301000-0000-4000-8000-000000000007";

beforeEach(() => {
  seed();
  fake.db.profiles.push({ id: CAROL, username: "carol", account_status: "active", suspended_until: null });
  fake.rpc.message_permission = () => ({ data: "ok", error: null });
});

test("signed out: 401", async () => {
  assert.equal((await post({ participantIds: [BOB] })).status, 401);
  assert.equal(fake.db.conversations, undefined);
});

test("Bearer: a new 1:1 is 201, the same 1:1 again is 200 with existing", async () => {
  const res = await post({ participantIds: [BOB] }, { as: "bearer:alice" });
  assert.equal(res.status, 201);
  const { id } = await json(res);
  assert.equal(fake.db.conversations.length, 1);
  assert.equal(fake.db.conversations[0].initiated_by, ALICE);
  assert.equal(fake.db.conversations[0].is_group, false);
  assert.deepEqual(
    fake.db.conversation_participants.map((p) => p.user_id).sort(),
    [ALICE, BOB].sort(),
  );
  await settled();
  assert.equal(fake.pushes.length, 0, "a 1:1 request is pushed with its first message");

  // The real query embeds participants; the fake returns them flat, so add them.
  fake.db.conversations[0].conversation_participants = [{ user_id: ALICE }, { user_id: BOB }];
  const again = await post({ participantIds: [BOB] }, { as: "bearer:alice" });
  assert.equal(again.status, 200);
  assert.deepEqual(await json(again), { id, existing: true });
});

test("cookie: a group sends the group-invite pushes", async () => {
  cookieAs(ALICE);
  const res = await post({ participantIds: [BOB, CAROL], title: "  Night shift  ", isGroup: true });
  assert.equal(res.status, 201);
  const { id } = await json(res);
  assert.equal(fake.db.conversations[0].title, "Night shift");
  assert.equal(fake.db.conversations[0].is_group, true);
  await settled();
  assert.deepEqual(fake.pushes, [{ kind: "group_invites", args: [ALICE, id] }]);
});

test("request rules: blocks and message settings are refused with the action's wording", async () => {
  // A block you made is seen directly (RLS lets you read your own blocks).
  fake.db.blocked_users = [{ blocker_id: ALICE, blocked_id: BOB }];
  let res = await post({ participantIds: [BOB] }, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.match((await json(res)).error, /blocked/);

  // A block against you is reported by message_permission() (security definer).
  fake.db.blocked_users = [{ blocker_id: BOB, blocked_id: ALICE }];
  fake.rpc.message_permission = ({ p_user_id }) => ({
    data: fake.db.blocked_users.some((b) => b.blocker_id === p_user_id) ? "blocked" : "ok",
    error: null,
  });
  res = await post({ participantIds: [BOB] }, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.match((await json(res)).error, /blocked/);

  fake.db.blocked_users = [];
  fake.rpc.message_permission = ({ p_user_id }) => ({ data: p_user_id === BOB ? "followers_only" : "ok", error: null });
  res = await post({ participantIds: [BOB] }, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).error, "Only users this person follows can message them.");

  res = await post({ participantIds: [BOB, CAROL], isGroup: true }, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.match((await json(res)).error, /Can't add @bob/);
  assert.equal(fake.db.conversations, undefined);
});

test("bad input", async () => {
  const as = "bearer:alice";
  assert.equal((await post({ participantIds: [] }, { as })).status, 400);
  assert.equal((await post({ participantIds: ["x) or (1=1"] }, { as })).status, 400);
  assert.equal((await post({ participantIds: [ALICE] }, { as })).status, 400);
  assert.equal((await post({ participantIds: [BOB, CAROL] }, { as })).status, 400, "two people need a group");
  assert.equal((await post({ participantIds: [BOB, CAROL], isGroup: true, title: "x".repeat(101) }, { as })).status, 400);
  assert.equal((await route.POST(req("POST", "/api/conversations", { as, raw: "participantIds=1", headers: { "content-type": "text/plain" } }))).status, 415);
});

test("another user's data: you start conversations only as yourself", async () => {
  // Even with someone else's id in the list, the conversation is yours.
  const res = await post({ participantIds: [BOB, SAM, CAROL], isGroup: true }, { as: "bearer:alice" });
  assert.equal(res.status, 201);
  assert.equal(fake.db.conversations[0].initiated_by, ALICE);
});

test("settings changed since the check: the database refuses, and nothing is left behind", async () => {
  let asked = 0;
  fake.rpc.message_permission = () => ({ data: asked++ === 0 ? "ok" : "none", error: null });
  const res = await post({ participantIds: [BOB] }, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.match((await json(res)).error, /isn't accepting messages/);
  assert.equal(fake.db.conversations?.length ?? 0, 0);
});

test("suspended: 403", async () => {
  const res = await post({ participantIds: [BOB] }, { as: "bearer:sam" });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).code, "suspended");
});

test("rate limit: 429 (messages), 503 when Valkey is down", async () => {
  exhaust("ratelimit:message", ALICE, 30);
  assert.equal((await post({ participantIds: [BOB] }, { as: "bearer:alice" })).status, 429);
  fake.redis.down = true;
  assert.equal((await post({ participantIds: [ALICE] }, { as: "bearer:bob" })).status, 503);
  assert.equal(fake.db.conversations, undefined);
});
