// Run with: npm test. Checks the DM image gate's decisions with a stubbed
// fetch; no network calls are made.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { moderateImageBuffer, moderateProfilePhoto, profilePhotoRules } from "./sightengine.ts";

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

// Profile photos (F.25): the stricter policy.
test("profile photos: swimwear, bikinis, lingerie and underwear pass", () => {
  assert.deepEqual(
    profilePhotoRules({
      nudity: { very_suggestive: 0.9, suggestive: 0.95, mildly_suggestive: 0.9, suggestive_classes: { bikini: 0.9, lingerie: 0.8 } },
      faces: [{ attributes: { minor: 0.05 } }],
      weapon: { classes: { firearm: 0.9 }, firearm_action: { aiming_safe: 0.9, aiming_threat: 0.01, aiming_camera: 0.02 } },
      offensive: { asian_swastika: 0.9, middle_finger: 0.9 },
      violence: { prob: 0.9, classes: { combat_sport: 0.9, physical_violence: 0.1 } },
    }),
    [],
  );
});

test("profile photos: each rule is named", () => {
  const cases = [
    [{ faces: [{ attributes: { minor: 0.2 } }, { attributes: { minor: 0.7 } }] }, ["minor"]],
    [{ nudity: { sexual_display: 0.8 } }, ["nudity"]],
    [{ nudity: { sexual_activity: 0.8 } }, ["sexual"]],
    [{ nudity: { erotica: 0.6 } }, ["sexual"]],
    [{ gore: { prob: 0.7 } }, ["gore"]],
    [{ violence: { prob: 0.9, classes: { physical_violence: 0.8 } } }, ["gore"]],
    [{ violence: 0.9 }, ["gore"]],
    [{ "self-harm": { prob: 0.8 } }, ["self_harm"]],
    [{ weapon: { firearm_action: { aiming_threat: 0.8 } } }, ["weapon"]],
    [{ weapon: { firearm_action: { aiming_camera: 0.8 } } }, ["weapon"]],
    [{ offensive: { nazi: 0.9 } }, ["hate"]],
    [{ offensive: { supremacist: 0.9, confederate: 0.9 } }, ["hate"]],
  ];
  for (const [result, rules] of cases) assert.deepEqual(profilePhotoRules(result), rules, JSON.stringify(result));
});

test("profile photos: the check posts the bytes with the face and hate-symbol models; failures are unchecked", async () => {
  stubFetch(json({ status: "success", faces: [{ attributes: { minor: 0.9 } }], nudity: { sexual_display: 0.9 } }));
  const r = await moderateProfilePhoto(bytes, "a.jpg", "image/jpeg");
  assert.deepEqual(r.rules.sort(), ["minor", "nudity"]);
  assert.equal(r.riskLevel, "critical");
  assert.match(calls[0].init.body.get("models"), /face-attributes/);
  assert.match(calls[0].init.body.get("models"), /offensive/);
  stubFetch(json({}, 500));
  assert.equal((await moderateProfilePhoto(bytes, "a.jpg", "image/jpeg")).unchecked, true);
  delete process.env.SIGHTENGINE_API_USER;
  process.env.NODE_ENV = "production";
  assert.equal((await moderateProfilePhoto(bytes, "a.jpg", "image/jpeg")).unchecked, true);
});
