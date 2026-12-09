// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, exhaust, json } from "../helpers.mjs";

const route = await import("../../app/api/upload/route.ts");

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const HEIC = new Uint8Array([0, 0, 0, 0x18, ...[..."ftypheic"].map((c) => c.charCodeAt(0))]);

function upload({ as, type = "image/png", prefix = "messages", name = "a.png", bytes = PNG, bucket = "ostracon-images" } = {}) {
  const form = new FormData();
  form.append("file", new File([bytes], name, { type }));
  if (bucket) form.append("bucket", bucket);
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

test("Bearer: a voice message, MP3 from the web or M4A from the app", async () => {
  const bytes = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0]);
  assert.equal((await upload({ as: "bearer:bob", type: "audio/mpeg", prefix: "voice", name: "v.mp3", bytes })).status, 200);
  assert.equal((await upload({ as: "bearer:bob", type: "audio/mp4", prefix: "voice", name: "v.m4a", bytes })).status, 200);
  assert.equal(fake.uploads[1].key, `voice/${BOB}/1-test.m4a`);
});

test("an avatar goes to the avatars bucket whatever bucket was sent", async () => {
  const res = await upload({ as: "bearer:bob", prefix: "avatars", bucket: "ostracon-images" });
  assert.equal(res.status, 200);
  assert.equal(fake.uploads[0].bucket, "ostracon-avatars");
  assert.equal((await json(res)).url, `https://cdn.test/ostracon-avatars/avatars/${BOB}/1-test.png`);
});

test("refusals say what went wrong, with a code", async () => {
  // Too big.
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  big.set(PNG);
  let res = await upload({ as: "bearer:bob", prefix: "avatars", bytes: big });
  assert.equal(res.status, 413);
  let body = await json(res);
  assert.equal(body.code, "too_large");
  assert.match(body.error, /too big/);

  // Wrong type: an iPhone HEIC photo, or bytes that aren't an image at all.
  res = await upload({ as: "bearer:bob", prefix: "avatars", type: "image/heic", name: "a.heic", bytes: HEIC });
  assert.equal(res.status, 415);
  body = await json(res);
  assert.equal(body.code, "wrong_type");
  assert.match(body.error, /JPEG, PNG, GIF or WebP/);
  res = await upload({ as: "bearer:bob", prefix: "covers", bytes: new Uint8Array([1, 2, 3]) });
  assert.equal((await json(res)).code, "wrong_type");

  // Refused by the image check.
  fake.imageVerdict = { blocked: true, flagged: true, unchecked: false, reasons: ["Nudity detected"] };
  res = await upload({ as: "bearer:bob", prefix: "covers" });
  assert.equal(res.status, 422);
  body = await json(res);
  assert.equal(body.code, "rejected");
  assert.equal(body.error, "This image can't be used as your banner: nudity detected.");

  // The check couldn't run.
  fake.imageVerdict = { blocked: false, flagged: false, unchecked: true, reasons: [] };
  res = await upload({ as: "bearer:bob", prefix: "avatars" });
  assert.equal(res.status, 503);
  assert.equal((await json(res)).code, "unchecked");

  // Storage failed.
  fake.imageVerdict = { blocked: false, flagged: false, unchecked: false, reasons: [] };
  fake.r2Fails = true;
  res = await upload({ as: "bearer:bob", prefix: "avatars" });
  assert.equal(res.status, 502);
  body = await json(res);
  assert.equal(body.code, "storage");
  assert.match(body.error, /couldn't save your photo/);
  assert.equal(fake.uploads.length, 0);
});

test("unknown upload paths are refused", async () => {
  for (const prefix of ["", "other", "../avatars"]) {
    const res = await upload({ as: "bearer:bob", prefix });
    assert.equal(res.status, 400, prefix);
    assert.equal((await json(res)).code, "bad_request");
  }
});

test("cookie: works as before", async () => {
  cookieAs(ALICE);
  assert.equal((await upload({ prefix: "avatars", bucket: "ostracon-avatars" })).status, 200);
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
