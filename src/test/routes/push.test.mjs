// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, exhaust, req, json } from "../helpers.mjs";

const route = await import("../../app/api/push/subscribe/route.ts");
const post = (body, opts = {}) => route.POST(req("POST", "/api/push/subscribe", { body, ...opts }));
const del = (body, opts = {}) => route.DELETE(req("DELETE", "/api/push/subscribe", { body, ...opts }));

const EXPO = "ExponentPushToken[abcdefghij0123456789]";
const WEB = JSON.stringify({ endpoint: "https://push.example/abc", keys: { p256dh: "k", auth: "a" } });

beforeEach(() => seed());

test("signed out: 401", async () => {
  assert.equal((await post({ token: EXPO, platform: "ios" })).status, 401);
  assert.equal((await del({ token: EXPO })).status, 401);
});

test("Bearer: registers an Expo token; again only refreshes last_used_at", async () => {
  assert.equal((await post({ token: EXPO, platform: "ios" }, { as: "bearer:alice" })).status, 200);
  const first = fake.db.push_tokens[0].last_used_at;
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await post({ token: EXPO, platform: "ios" }, { as: "bearer:alice" })).status, 200);
  assert.equal(fake.db.push_tokens.length, 1);
  assert.equal(fake.db.push_tokens[0].user_id, ALICE);
  assert.ok(fake.db.push_tokens[0].last_used_at > first);
});

test("one device, two accounts: a row each", async () => {
  await post({ token: EXPO, platform: "android" }, { as: "bearer:alice" });
  await post({ token: EXPO, platform: "android" }, { as: "bearer:bob" });
  assert.deepEqual(fake.db.push_tokens.map((t) => t.user_id).sort(), [ALICE, BOB].sort());
});

test("cookie: the web subscription (platform defaults to web)", async () => {
  cookieAs(ALICE);
  assert.equal((await post({ token: WEB })).status, 200);
  assert.equal(fake.db.push_tokens[0].platform, "web");
  assert.equal((await del({ token: WEB })).status, 200);
  assert.deepEqual(fake.db.push_tokens, []);
});

test("platform must be web, ios or android, with a token to match", async () => {
  const as = "bearer:alice";
  let res = await post({ token: EXPO, platform: "windows" }, { as });
  assert.equal(res.status, 400);
  assert.match((await json(res)).error, /web, ios or android/);
  assert.equal((await post({ token: "not-expo", platform: "ios" }, { as })).status, 400);
  assert.equal((await post({ token: EXPO, platform: "web" }, { as })).status, 400);
  assert.equal((await post({ platform: "ios" }, { as })).status, 400);
  assert.equal((await post({ token: "x".repeat(5000), platform: "web" }, { as })).status, 400);
  assert.equal(fake.db.push_tokens, undefined);
});

test("another user's data: DELETE removes only your own row for the token", async () => {
  fake.db.push_tokens = [
    { user_id: ALICE, token: EXPO, platform: "ios" },
    { user_id: BOB, token: EXPO, platform: "ios" },
  ];
  assert.equal((await del({ token: EXPO }, { as: "bearer:bob" })).status, 200);
  assert.deepEqual(fake.db.push_tokens.map((t) => t.user_id), [ALICE]);
});

test("suspended: can't register, can still remove a token when signing out", async () => {
  const res = await post({ token: EXPO, platform: "ios" }, { as: "bearer:sam" });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).code, "suspended");
  assert.equal((await del({ token: EXPO }, { as: "bearer:sam" })).status, 200);
});

test("rate limit: 429, and 503 when Valkey is down", async () => {
  exhaust("ratelimit:push", ALICE, 30);
  assert.equal((await post({ token: EXPO, platform: "ios" }, { as: "bearer:alice" })).status, 429);
  fake.redis.down = true;
  assert.equal((await post({ token: EXPO, platform: "ios" }, { as: "bearer:bob" })).status, 503);
});
