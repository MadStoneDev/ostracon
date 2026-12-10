// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, json } from "../helpers.mjs";

const route = await import("../../app/api/users/[id]/communities/route.ts");

const NIGHT = "c0000000-0000-4000-8000-000000000001";
const AFTER = "c0000000-0000-4000-8000-000000000002";
const params = (id) => ({ params: Promise.resolve({ id }) });
const get = (handle, as = "bearer:alice") => route.GET(req("GET", `/api/users/${handle}/communities`, { as }), params(handle));

beforeEach(() => {
  seed();
  fake.db.communities = [
    { id: NIGHT, name: "night-shift", display_name: "Night Shift", description: "Awake.", avatar_url: null, member_count: 3200, is_nsfw: false },
    { id: AFTER, name: "after-dark", display_name: "After Dark", description: null, avatar_url: null, member_count: 40, is_nsfw: true },
  ];
  fake.db.community_members = [
    { community_id: NIGHT, user_id: BOB, role: "moderator" },
    { community_id: AFTER, user_id: BOB, role: "member" },
  ];
  fake.db.blocked_users = [];
});

test("signed out: 401; suspended: 403", async () => {
  assert.equal((await route.GET(req("GET", "/api/users/bob/communities"), params("bob"))).status, 401);
  assert.equal((await get("bob", "bearer:sam")).status, 403);
});

test("someone's communities: NSFW ones only with the viewer's opt-in", async () => {
  let res = await get("bob");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  let body = await json(res);
  assert.deepEqual(body.communities, [
    { id: NIGHT, name: "night-shift", displayName: "Night Shift", description: "Awake.", avatarUrl: null, memberCount: 3200, isNsfw: false, role: "moderator" },
  ]);

  fake.db.profile_private.find((p) => p.user_id === ALICE).show_nsfw = true;
  body = await json(await get("@bob"));
  assert.deepEqual(body.communities.map((c) => c.name), ["night-shift", "after-dark"]);
});

test("your own: every community you're in, NSFW included", async () => {
  const body = await json(await get("bob", "bearer:bob"));
  assert.deepEqual(body.communities.map((c) => c.name), ["night-shift", "after-dark"]);
});

test("a block either way: nothing", async () => {
  fake.db.blocked_users = [{ blocker_id: BOB, blocked_id: ALICE }];
  assert.deepEqual((await json(await get("bob"))).communities, []);
  fake.db.blocked_users = [{ blocker_id: ALICE, blocked_id: BOB }];
  assert.deepEqual((await json(await get("bob"))).communities, []);
});

test("no such person, or the anonymous placeholder: 404", async () => {
  assert.equal((await get("nobody")).status, 404);
  assert.equal((await get("")).status, 404);
});
