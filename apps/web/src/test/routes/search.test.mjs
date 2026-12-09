// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, exhaust, req, json } from "../helpers.mjs";

const route = await import("../../app/api/search/route.ts");
const search = (query, opts = {}) => route.GET(req("GET", `/api/search?${query}`, opts));

beforeEach(() => {
  seed();
  // Alice has opted in to NSFW.
  fake.db.profile_private.find((p) => p.user_id === ALICE).show_nsfw = true;
  fake.db.tags = [
    { id: "t1", tag: "night", slug: "night", usage_count: 9, category: "mood" },
    { id: "t2", tag: "night play", slug: "night-play", usage_count: 5, category: "kink" },
    { id: "t3", tag: "night rough sex", slug: "night-rough-sex", usage_count: 3, category: null },
  ];
  fake.db.communities = [
    { id: "c1", name: "night", display_name: "Night", member_count: 3, is_nsfw: false },
    { id: "c2", name: "nightlife", display_name: "Nightlife (18+)", member_count: 2, is_nsfw: true },
  ];
  fake.db.stories = [];
  fake.db.fragments = [];
  fake.db.fragments_tags = [];
});

const tagNames = (body) => body.tags.map((t) => t.tag);

test("signed out: 401", async () => {
  assert.equal((await search("q=night")).status, 401);
});

test("Bearer: explicit tags are never returned, whatever the opt-in", async () => {
  const res = await search("q=night&tab=tags", { as: "bearer:alice" });
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.query, "night");
  assert.equal(body.tab, "tags");
  assert.deepEqual(tagNames(body), ["night"]);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
});

test("APP_NSFW unset (follow_web): the apps follow the web opt-in", async () => {
  delete process.env.APP_NSFW;
  cookieAs(ALICE);
  let body = await json(await search("q=night&tab=communities"));
  assert.deepEqual(body.communities.map((c) => c.name), ["night", "nightlife"]);

  body = await json(await search("q=night&tab=communities", { as: "bearer:alice", headers: { "x-ostracon-client": "ios" } }));
  assert.deepEqual(body.communities.map((c) => c.name), ["night", "nightlife"]);
  // Explicit tags stay out of this route whatever the setting.
  body = await json(await search("q=night&tab=tags", { as: "bearer:alice" }));
  assert.ok(!tagNames(body).some((t) => /kink|explicit/i.test(t)));
});

test("APP_NSFW=off: no NSFW in the apps whatever the opt-in; the web is unaffected", async () => {
  process.env.APP_NSFW = "off";
  try {
    cookieAs(ALICE);
    let body = await json(await search("q=night&tab=communities"));
    assert.deepEqual(body.communities.map((c) => c.name), ["night", "nightlife"]);

    body = await json(await search("q=night&tab=communities", { as: "bearer:alice", headers: { "x-ostracon-client": "ios" } }));
    assert.deepEqual(body.communities.map((c) => c.name), ["night"]);
    body = await json(await search("q=night&tab=communities", { as: "bearer:alice" }));
    assert.deepEqual(body.communities.map((c) => c.name), ["night"], "a Bearer token is the app");
    cookieAs(ALICE);
    body = await json(await search("q=night&tab=communities&client=app"));
    assert.deepEqual(body.communities.map((c) => c.name), ["night"], "client=app is the app");
  } finally {
    delete process.env.APP_NSFW;
  }
});

test("another user's data: NSFW stays hidden for accounts that haven't opted in", async () => {
  const body = await json(await search("q=night", { as: "bearer:bob" }));
  assert.deepEqual(body.communities.map((c) => c.name), ["night"]);
  assert.deepEqual(tagNames(body), ["night"]);
  void BOB;
});

test("people you've blocked don't appear", async () => {
  fake.db.blocked_users = [{ blocker_id: ALICE, blocked_id: BOB }];
  fake.db.muted_users = [];
  fake.db.profiles.find((p) => p.id === BOB).username = "nightbob";
  const body = await json(await search("q=night&tab=people", { as: "bearer:alice" }));
  assert.deepEqual(body.people, []);
});

test("an empty query is an empty result", async () => {
  const body = await json(await search("q=%20", { as: "bearer:alice" }));
  assert.deepEqual(body.people, []);
  assert.deepEqual(body.tags, []);
});

test("suspended: 403", async () => {
  assert.equal((await search("q=night", { as: "bearer:sam" })).status, 403);
});

test("rate limit: 429, and 503 when Valkey is down", async () => {
  exhaust("ratelimit:search", ALICE, 60);
  assert.equal((await search("q=night", { as: "bearer:alice" })).status, 429);
  fake.redis.down = true;
  assert.equal((await search("q=night", { as: "bearer:bob" })).status, 503);
});

test("people carry the public supporter flag", async () => {
  fake.db.blocked_users = [];
  fake.db.muted_users = [];
  fake.db.profiles.find((p) => p.id === ALICE).username = "nightalice";
  fake.db.profiles.find((p) => p.id === BOB).username = "nightbob";
  fake.db.subscriptions = [
    { profile_id: BOB, status: "active", current_period_end: new Date(Date.now() + 864e5).toISOString() },
    { profile_id: ALICE, status: "canceled", current_period_end: null },
  ];
  const body = await json(await search("q=night&tab=people", { as: "bearer:bob" }));
  const flags = Object.fromEntries(body.people.map((p) => [p.username, p.supporter]));
  assert.deepEqual(flags, { nightalice: false, nightbob: true });
});
