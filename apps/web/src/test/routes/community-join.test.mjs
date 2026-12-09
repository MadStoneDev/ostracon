// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, exhaust, req, params, json } from "../helpers.mjs";

const route = await import("../../app/api/communities/[name]/join/route.ts");
const join = (name, as) => route.POST(req("POST", `/api/communities/${name}/join`, { as }), params({ name }));
const leave = (name, as) => route.DELETE(req("DELETE", `/api/communities/${name}/join`, { as }), params({ name }));

beforeEach(() => {
  seed();
  fake.db.communities = [
    { id: "c-open", name: "night", join_type: "open", created_by: BOB },
    { id: "c-closed", name: "grief", join_type: "approval_required", created_by: BOB },
  ];
});

test("signed out: 401", async () => {
  assert.equal((await join("night")).status, 401);
  assert.equal((await leave("night")).status, 401);
});

test("Bearer: join an open community, then leave", async () => {
  let res = await join("night", "bearer:alice");
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { status: "joined" });
  assert.deepEqual(fake.db.community_members, [{ community_id: "c-open", user_id: ALICE, role: "member" }]);
  res = await leave("night", "bearer:alice");
  assert.deepEqual(await json(res), { status: "none" });
  assert.deepEqual(fake.db.community_members, []);
});

test("cookie: ask to join, withdraw the request", async () => {
  cookieAs(ALICE);
  let res = await join("grief");
  assert.deepEqual(await json(res), { status: "requested" });
  assert.equal(fake.db.community_join_requests[0].user_id, ALICE);
  res = await leave("grief");
  assert.deepEqual(await json(res), { status: "none" });
});

test("another user's data: leaving removes only your own membership", async () => {
  fake.db.community_members = [{ community_id: "c-open", user_id: BOB, role: "member" }];
  const res = await leave("night", "bearer:alice");
  assert.equal(res.status, 400);
  assert.equal(fake.db.community_members.length, 1);
});

test("banned from the community: 403; unknown community: 404", async () => {
  fake.db.community_bans = [{ community_id: "c-open", user_id: ALICE, expires_at: null }];
  assert.equal((await join("night", "bearer:alice")).status, 403);
  assert.equal((await join("nope", "bearer:alice")).status, 404);
});

test("suspended account: 403", async () => {
  assert.equal((await join("night", "bearer:sam")).status, 403);
  assert.equal((await leave("night", "bearer:sam")).status, 403);
  assert.equal(fake.db.community_members, undefined);
});

test("rate limit: 429, and 503 when Valkey is down", async () => {
  exhaust("ratelimit:community", ALICE, 10);
  assert.equal((await join("night", "bearer:alice")).status, 429);
  fake.redis.down = true;
  assert.equal((await join("night", "bearer:bob")).status, 503);
});
