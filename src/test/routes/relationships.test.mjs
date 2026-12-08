// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, cookieAs, exhaust, req, params, json, settled } from "../helpers.mjs";

const follow = await import("../../app/api/users/[id]/follow/route.ts");
const block = await import("../../app/api/users/[id]/block/route.ts");
const mute = await import("../../app/api/users/[id]/mute/route.ts");

beforeEach(() => seed());

const put = (route, id, opts) => route.PUT(req("PUT", `/api/users/${id}/x`, opts), params({ id }));
const del = (route, id, opts) => route.DELETE(req("DELETE", `/api/users/${id}/x`, opts), params({ id }));

test("signed out: 401", async () => {
  for (const route of [follow, block, mute]) {
    assert.equal((await put(route, BOB, {})).status, 401);
    assert.equal((await del(route, BOB, {})).status, 401);
  }
  assert.equal((await put(follow, BOB, { as: "bearer:nobody" })).status, 401);
  assert.equal(fake.db.follows, undefined);
});

test("follow with Bearer: row, notification and the new-follower push", async () => {
  const res = await put(follow, BOB, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { following: true });
  assert.deepEqual(fake.db.follows, [{ follower_id: ALICE, following_id: BOB }]);
  assert.deepEqual(fake.rpcCalls.map((c) => [c.name, c.args.p_user_id, c.uid]), [["create_notification", BOB, ALICE]]);
  await settled();
  assert.deepEqual(fake.pushes, [{ kind: "new_follower", args: [ALICE, BOB] }]);

  // Again: still 200, no second notification or push.
  assert.equal((await put(follow, BOB, { as: "bearer:alice" })).status, 200);
  await settled();
  assert.equal(fake.pushes.length, 1);
  assert.equal(fake.rpcCalls.length, 1);
});

test("follow with the cookie, then unfollow", async () => {
  cookieAs(ALICE);
  assert.equal((await put(follow, BOB, {})).status, 200);
  const res = await del(follow, BOB, {});
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { following: false });
  assert.deepEqual(fake.db.follows, []);
});

test("a Bearer token wins over the cookie: you act only as the token's account", async () => {
  cookieAs(BOB);
  await put(follow, BOB, { as: "bearer:alice" });
  assert.deepEqual(fake.db.follows, [{ follower_id: ALICE, following_id: BOB }]);
});

test("another user's data: unfollow removes only your own follow", async () => {
  fake.db.follows = [{ follower_id: BOB, following_id: SAM }];
  assert.equal((await del(follow, SAM, { as: "bearer:alice" })).status, 200);
  assert.deepEqual(fake.db.follows, [{ follower_id: BOB, following_id: SAM }]);
  // Unblock and unmute likewise.
  fake.db.blocked_users = [{ blocker_id: BOB, blocked_id: SAM }];
  fake.db.muted_users = [{ muter_id: BOB, muted_id: SAM, muted_until: null }];
  await del(block, SAM, { as: "bearer:alice" });
  await del(mute, SAM, { as: "bearer:alice" });
  assert.equal(fake.db.blocked_users.length, 1);
  assert.equal(fake.db.muted_users.length, 1);
});

test("self, unknown users, the anonymous placeholder and bad ids", async () => {
  assert.equal((await put(follow, ALICE, { as: "bearer:alice" })).status, 400);
  assert.equal((await put(follow, "00000000-0000-4000-a000-00000000a404", { as: "bearer:alice" })).status, 400);
  assert.equal((await put(follow, "99999999-0000-4000-8000-000000000000", { as: "bearer:alice" })).status, 404);
  assert.equal((await put(follow, "not-a-uuid", { as: "bearer:alice" })).status, 404);
});

test("can't follow across a block", async () => {
  fake.db.blocked_users = [{ blocker_id: BOB, blocked_id: ALICE }];
  const res = await put(follow, BOB, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.equal(fake.pushes.length, 0);
});

test("block unfollows both ways", async () => {
  fake.db.follows = [
    { follower_id: ALICE, following_id: BOB },
    { follower_id: BOB, following_id: ALICE },
  ];
  // Both deletes are sent; the fake's RLS only lets a follower delete their
  // own row, so only Alice's follow is checked here.
  const res = await put(block, BOB, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { blocked: true });
  assert.deepEqual(fake.db.blocked_users, [{ blocker_id: ALICE, blocked_id: BOB }]);
  assert.ok(!fake.db.follows.some((f) => f.follower_id === ALICE));
});

test("mute, timed mute and bad hours", async () => {
  let res = await put(mute, BOB, { as: "bearer:alice", body: { hours: 24 } });
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.muted, true);
  assert.ok(Date.parse(body.mutedUntil) > Date.now() + 23 * 3600e3);
  res = await put(mute, BOB, { as: "bearer:alice" });
  assert.equal((await json(res)).mutedUntil, body.mutedUntil, "muting again keeps the mute");
  assert.equal((await put(mute, SAM, { as: "bearer:alice", body: { hours: -1 } })).status, 400);
  assert.equal((await put(mute, SAM, { as: "bearer:alice", body: { hours: "1" } })).status, 400);
  assert.equal((await put(mute, SAM, { as: "bearer:alice", raw: "hours=1", headers: { "content-type": "application/x-www-form-urlencoded" } })).status, 415);
});

test("suspended, banned, under-21 and set-up-needed accounts are refused", async () => {
  for (const [who, code] of [["sam", "suspended"], ["ban", "banned"], ["kid", "age_restricted"], ["new", "setup_required"]]) {
    const res = await put(follow, BOB, { as: `bearer:${who}` });
    assert.equal(res.status, 403, who);
    assert.equal((await json(res)).code, code);
  }
  cookieAs(SAM);
  assert.equal((await put(follow, BOB, {})).status, 403);
  assert.equal(fake.db.follows, undefined);

});

test("an ended suspension no longer blocks", async () => {
  fake.db.profiles.find((p) => p.id === SAM).suspended_until = new Date(Date.now() - 1000).toISOString();
  assert.equal((await put(follow, BOB, { as: "bearer:sam" })).status, 200);
});

test("rate limit: 429, and 503 when Valkey is down (fails closed)", async () => {
  exhaust("ratelimit:write", ALICE, 20);
  const res = await put(follow, BOB, { as: "bearer:alice" });
  assert.equal(res.status, 429);
  assert.equal(res.headers.get("retry-after"), "60");
  assert.equal(fake.db.follows, undefined);

  fake.redis.down = true;
  assert.equal((await put(block, BOB, { as: "bearer:bob" })).status, 503);
  assert.equal(fake.db.blocked_users, undefined);
});
