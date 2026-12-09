// Run with: npm test
// F.10: two-factor and the current Terms on every signed-in API route, old
// and new (src/lib/server/caller-gate.ts), and the Terms route.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, NEW, fake, seed, cookieAs, req, json, withTwoFactor, jwtWith } from "../helpers.mjs";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";

const search = await import("../../app/api/search/route.ts");
const stories = await import("../../app/api/stories/route.ts");
const checkUsername = await import("../../app/api/check-username/route.ts");
const pinLock = await import("../../app/api/pin/check-lock/route.ts");
const push = await import("../../app/api/push/subscribe/route.ts");
const exp = await import("../../app/api/account/export/route.ts");
const terms = await import("../../app/api/account/terms/route.ts");
const setup = await import("../../app/api/profile/setup/route.ts");

const EXPO = "ExponentPushToken[abcdefghij0123456789]";
const get = (mod, path, opts) => mod.GET(req("GET", path, opts));

beforeEach(() => {
  seed();
  fake.db.communities = [];
  fake.db.tags = [];
});

test("two-factor on: an aal1 Bearer token is refused everywhere with mfa_required", async () => {
  const { aal1, aal2 } = withTwoFactor(ALICE);
  for (const [mod, path] of [
    [search, "/api/search?q=x"], // apiAuth (F.9 routes)
    [stories, "/api/stories"], // apiCaller (Phase D routes)
    [checkUsername, "/api/check-username?username=newname"], // was cookie-only
    [pinLock, "/api/pin/check-lock"], // was cookie-only
  ]) {
    const res = await get(mod, path, { token: aal1 });
    assert.equal(res.status, 403, path);
    assert.equal((await json(res)).code, "mfa_required", path);
    assert.equal((await get(mod, path, { token: aal2 })).status, 200, `${path} at aal2`);
  }
});

test("two-factor on: the web's cookie session at aal1 is refused too", async () => {
  const { aal1, aal2 } = withTwoFactor(ALICE);
  cookieAs(ALICE);
  fake.cookieToken = aal1;
  let res = await get(search, "/api/search?q=x");
  assert.equal(res.status, 403);
  assert.equal((await json(res)).code, "mfa_required");
  fake.cookieToken = aal2;
  assert.equal((await get(search, "/api/search?q=x")).status, 200);
});

test("two-factor off: aal1 is fine", async () => {
  const token = jwtWith({ sub: ALICE, aal: "aal1" });
  fake.tokens[token] = fake.users[ALICE];
  assert.equal((await get(search, "/api/search?q=x", { token })).status, 200);
});

test("two-factor: removing a push token (signing out) works at aal1; adding one doesn't", async () => {
  const { aal1 } = withTwoFactor(ALICE);
  fake.db.push_tokens = [{ user_id: ALICE, token: EXPO, platform: "ios" }];
  assert.equal((await push.DELETE(req("DELETE", "/api/push/subscribe", { token: aal1, body: { token: EXPO } }))).status, 200);
  assert.equal((await push.POST(req("POST", "/api/push/subscribe", { token: aal1, body: { token: EXPO, platform: "ios" } }))).status, 403);
});

test("terms not accepted: terms_required, with the versions and the route to accept them", async () => {
  fake.db.terms_acceptances = fake.db.terms_acceptances.filter((t) => t.user_id !== ALICE);
  for (const [mod, path] of [
    [search, "/api/search?q=x"],
    [stories, "/api/stories"],
    [checkUsername, "/api/check-username?username=newname"],
  ]) {
    const res = await get(mod, path, { as: "bearer:alice" });
    assert.equal(res.status, 403, path);
    assert.deepEqual(await json(res), {
      error: "Please accept the updated Terms of Service and Privacy Policy to continue.",
      code: "terms_required",
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
      acceptAt: "/api/account/terms",
    }, path);
  }
  assert.equal(
    (await push.POST(req("POST", "/api/push/subscribe", { as: "bearer:alice", body: { token: EXPO, platform: "ios" } }))).status,
    403,
  );
});

test("terms not accepted: export, deletion's route, push removal, the PIN lock check and the Terms route stay open", async () => {
  fake.db.terms_acceptances = [];
  assert.equal((await get(exp, "/api/account/export", { as: "bearer:alice" })).status, 200);
  assert.equal((await push.DELETE(req("DELETE", "/api/push/subscribe", { as: "bearer:alice", body: { token: EXPO } }))).status, 200);
  assert.equal((await get(pinLock, "/api/pin/check-lock", { as: "bearer:alice" })).status, 200);
  assert.equal((await get(terms, "/api/account/terms", { as: "bearer:alice" })).status, 200);
});

test("no profile yet: setup isn't asked to accept the Terms first (it accepts them itself)", async () => {
  fake.db.terms_acceptances = [];
  const res = await get(stories, "/api/stories", { as: "bearer:new" });
  assert.notEqual((await json(res)).code, "terms_required");
  const s = await setup.POST(req("POST", "/api/profile/setup", { as: "bearer:new", body: {} }));
  assert.notEqual((await json(s)).code, "terms_required");
  void NEW;
});

test("GET /api/account/terms: the current versions and whether they're accepted", async () => {
  let body = await json(await get(terms, "/api/account/terms", { as: "bearer:alice" }));
  assert.deepEqual(body, {
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    termsUrl: "/terms-of-service",
    privacyUrl: "/privacy-policy",
    accepted: true,
  });
  fake.db.terms_acceptances = [];
  body = await json(await get(terms, "/api/account/terms", { as: "bearer:alice" }));
  assert.equal(body.accepted, false);
  assert.equal((await get(terms, "/api/account/terms")).status, 401);
});

test("POST /api/account/terms: accepts the current versions as the caller, then the routes open", async () => {
  fake.db.terms_acceptances = [];
  fake.rpc.accept_terms = (args, uid) => {
    fake.db.terms_acceptances.push({ user_id: uid, terms_version: args.p_terms_version, privacy_version: args.p_privacy_version });
    return { data: new Date().toISOString(), error: null };
  };
  const post = (body) => terms.POST(req("POST", "/api/account/terms", { as: "bearer:alice", body }));

  let res = await post({ termsVersion: "2020-01-01", privacyVersion: PRIVACY_VERSION });
  assert.equal(res.status, 409, "an old version can't be accepted");
  assert.equal(fake.rpcCalls.length, 0);

  res = await post({ termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
  assert.equal(res.status, 200);
  assert.equal((await json(res)).accepted, true);
  assert.deepEqual(fake.rpcCalls.map((c) => [c.name, c.uid]), [["accept_terms", ALICE]]);
  assert.equal((await get(search, "/api/search?q=x", { as: "bearer:alice" })).status, 200);
});

test("POST /api/account/terms: two-factor still applies", async () => {
  const { aal1 } = withTwoFactor(ALICE);
  fake.db.terms_acceptances = [];
  const res = await terms.POST(req("POST", "/api/account/terms", { token: aal1, body: { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } }));
  assert.equal((await json(res)).code, "mfa_required");
});
