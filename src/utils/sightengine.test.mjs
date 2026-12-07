// Run with: npm test. Checks the DM image gate's decisions with a stubbed
// fetch; no network calls are made.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { moderateImageBuffer } from "./sightengine.ts";

const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
const realFetch = globalThis.fetch;
const env = { ...process.env };
let calls = [];

function stubFetch(response) {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (response instanceof Error) throw response;
    return response;
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  process.env.SIGHTENGINE_API_USER = "user";
  process.env.SIGHTENGINE_API_SECRET = "secret";
  process.env.NODE_ENV = "test";
});

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...env };
});

test("explicit image is blocked, and the bytes are posted (not a URL)", async () => {
  stubFetch(json({ status: "success", nudity: { sexual_activity: 0.95 } }));
  const r = await moderateImageBuffer(bytes, "a.jpg", "image/jpeg");
  assert.equal(r.blocked, true);
  assert.equal(r.unchecked, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, "POST");
  assert.ok(calls[0].init.body instanceof FormData);
  assert.ok(calls[0].init.body.get("media") instanceof Blob);
  assert.equal(calls[0].init.body.get("url"), null);
});

test("clean image passes", async () => {
  stubFetch(json({ status: "success", nudity: { none: 0.99 } }));
  const r = await moderateImageBuffer(bytes, "a.jpg", "image/jpeg");
  assert.equal(r.blocked, false);
  assert.equal(r.flagged, false);
  assert.equal(r.unchecked, false);
});

test("violent image is flagged but not blocked", async () => {
  stubFetch(json({ status: "success", violence: 0.9 }));
  const r = await moderateImageBuffer(bytes, "a.jpg", "image/jpeg");
  assert.equal(r.blocked, false);
  assert.equal(r.flagged, true);
});

test("API error, failure status or network error is 'unchecked', not a pass", async () => {
  for (const res of [
    json({}, 500),
    json({ status: "failure", error: { message: "bad key" } }),
    new Error("network down"),
  ]) {
    stubFetch(res);
    const r = await moderateImageBuffer(bytes, "a.jpg", "image/jpeg");
    assert.equal(r.unchecked, true);
  }
});

test("missing credentials: refused in production, skipped in development", async () => {
  delete process.env.SIGHTENGINE_API_USER;
  stubFetch(new Error("should not be called"));

  process.env.NODE_ENV = "production";
  assert.equal((await moderateImageBuffer(bytes, "a.jpg", "image/jpeg")).unchecked, true);

  process.env.NODE_ENV = "development";
  const dev = await moderateImageBuffer(bytes, "a.jpg", "image/jpeg");
  assert.equal(dev.unchecked, false);
  assert.equal(dev.blocked, false);
  assert.equal(calls.length, 0);
});
