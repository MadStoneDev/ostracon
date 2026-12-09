// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, exhaust, json } from "../helpers.mjs";

const route = await import("../../app/api/upload/route.ts");

function upload({ as, type = "image/png", prefix = "messages", name = "a.png" } = {}) {
  const form = new FormData();
  form.append("file", new File([new Uint8Array([1, 2, 3])], name, { type }));
  form.append("bucket", "ostracon-images");
  if (prefix) form.append("prefix", prefix);
  const headers = as?.startsWith("bearer:") ? { authorization: `Bearer tok-${as.slice(7)}` } : {};
  return route.POST(new Request("https://ostracon.test/api/upload", { method: "POST", body: form, headers }));
}

beforeEach(() => seed());

test("signed out: 401", async () => {
  assert.equal((await upload()).status, 401);
  assert.equal(fake.uploads.length, 0);
});

test("Bearer: a DM image is checked and stored under your id", async () => {
  const res = await upload({ as: "bearer:bob" });
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.url, `https://cdn.test/ostracon-images/messages/${BOB}/1-test.png`);
  assert.equal(fake.uploads[0].key, `messages/${BOB}/1-test.png`);
});

test("Bearer: a voice message", async () => {
  const res = await upload({ as: "bearer:bob", type: "audio/mpeg", prefix: "voice", name: "v.mp3" });
  assert.equal(res.status, 200);
});

test("cookie: works as before", async () => {
  cookieAs(ALICE);
  assert.equal((await upload({ prefix: "avatars" })).status, 200);
  assert.equal(fake.uploads[0].key, `avatars/${ALICE}/1-test.png`);
});

test("another user's data: uploads always land under the caller's own id", async () => {
  cookieAs(BOB);
  await upload({ as: "bearer:alice" });
  assert.ok(fake.uploads[0].key.startsWith(`messages/${ALICE}/`));
});

test("a rejected image is refused (422) and never stored", async () => {
  fake.imageVerdict = { blocked: true, flagged: true, unchecked: false, reasons: ["nudity"] };
  fake.rpc = {};
  const res = await upload({ as: "bearer:alice" });
  assert.equal(res.status, 422);
  assert.equal(fake.uploads.length, 0);
});

test("suspended: 403", async () => {
  const res = await upload({ as: "bearer:sam" });
  assert.equal(res.status, 403);
  assert.equal(fake.uploads.length, 0);
});

test("rate limit: 429, and 503 when Valkey is down", async () => {
  exhaust("ratelimit:write", `upload:${ALICE}`, 20);
  assert.equal((await upload({ as: "bearer:alice" })).status, 429);
  fake.redis.down = true;
  assert.equal((await upload({ as: "bearer:bob" })).status, 503);
  assert.equal(fake.uploads.length, 0);
});
