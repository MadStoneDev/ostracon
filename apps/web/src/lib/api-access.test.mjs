// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { API_MIN_AGE, ageOn, apiAccessDenial, isAppRequest } from "./api-access.ts";
import { MIN_AGE } from "@ostracon/shared/age";

const now = new Date("2026-12-09T12:00:00Z");
const active = { username: "nora", account_status: "active", suspended_until: null };

test("the API's minimum age is the site's", () => {
  assert.equal(API_MIN_AGE, MIN_AGE);
});

test("ages count whole years, birthdays included", () => {
  assert.equal(ageOn("2005-12-09", now), 21);
  assert.equal(ageOn("2005-12-10", now), 20);
  assert.equal(ageOn("nonsense", now), null);
  assert.equal(ageOn(null, now), null);
});

test("an active, set-up adult may carry on", () => {
  assert.equal(apiAccessDenial(active, "1990-01-01", {}, now), null);
});

test("suspended (until it ends), banned and deactivated are refused", () => {
  const until = "2026-12-20T00:00:00Z";
  assert.deepEqual(apiAccessDenial({ ...active, account_status: "suspended", suspended_until: until }, "1990-01-01", {}, now), {
    status: 403,
    code: "suspended",
    error: "Your account is suspended.",
    suspendedUntil: until,
  });
  assert.equal(
    apiAccessDenial({ ...active, account_status: "suspended", suspended_until: "2026-12-01T00:00:00Z" }, "1990-01-01", {}, now),
    null,
  );
  assert.equal(apiAccessDenial({ ...active, account_status: "suspended" }, "1990-01-01", {}, now)?.code, "suspended");
  assert.equal(apiAccessDenial({ ...active, account_status: "banned" }, "1990-01-01", {}, now)?.code, "banned");
  assert.equal(apiAccessDenial({ ...active, account_status: "deactivated" }, "1990-01-01", {}, now)?.code, "deactivated");
});

test("under 21 is refused", () => {
  assert.equal(apiAccessDenial(active, "2005-12-10", {}, now)?.code, "age_restricted");
});

test("set-up profiles only, except for profile setup", () => {
  assert.equal(apiAccessDenial(null, null, {}, now)?.code, "setup_required");
  assert.equal(apiAccessDenial({ ...active, username: null }, "1990-01-01", {}, now)?.code, "setup_required");
  assert.equal(apiAccessDenial(active, null, {}, now)?.code, "setup_required");
  assert.equal(apiAccessDenial(null, null, { allowIncomplete: true }, now), null);
  // Setup still refuses a suspended account.
  assert.equal(apiAccessDenial({ ...active, username: null, account_status: "banned" }, null, { allowIncomplete: true }, now)?.code, "banned");
});

test("data rights stay open to restricted accounts", () => {
  const opts = { allowRestricted: true, allowIncomplete: true };
  assert.equal(apiAccessDenial({ ...active, account_status: "banned" }, "1990-01-01", opts, now), null);
  assert.equal(apiAccessDenial({ ...active, account_status: "deactivated" }, "1990-01-01", opts, now), null);
  assert.equal(apiAccessDenial(active, "2010-01-01", opts, now), null);
});

test("app requests are told apart by header or marker", () => {
  assert.equal(isAppRequest("ios"), true);
  assert.equal(isAppRequest(" Android "), true);
  assert.equal(isAppRequest(null, "app"), true);
  assert.equal(isAppRequest("web", "web"), false);
  assert.equal(isAppRequest(undefined), false);
});

// --- F.10: two-factor and the current Terms ---------------------------------
import { assuranceDenial, hasVerifiedFactor, termsDenial, tokenAal, TERMS_ACCEPT_PATH } from "./api-access.ts";

const jwt = (claims) =>
  `${Buffer.from('{"alg":"HS256"}').toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;

test("tokenAal reads the aal claim, and nothing from junk", () => {
  assert.equal(tokenAal(jwt({ aal: "aal2" })), "aal2");
  assert.equal(tokenAal(jwt({ aal: "aal1", sub: "x" })), "aal1");
  assert.equal(tokenAal(jwt({ sub: "x" })), null);
  assert.equal(tokenAal("tok-alice"), null);
  assert.equal(tokenAal("a.!!!.c"), null);
  assert.equal(tokenAal(null), null);
});

test("only verified factors count as two-factor being on", () => {
  assert.equal(hasVerifiedFactor([{ status: "verified" }]), true);
  assert.equal(hasVerifiedFactor([{ status: "unverified" }]), false);
  assert.equal(hasVerifiedFactor([]), false);
  assert.equal(hasVerifiedFactor(undefined), false);
});

test("two-factor on: an aal1 session is refused with mfa_required; aal2 carries on", () => {
  assert.equal(assuranceDenial("aal1", false), null);
  assert.equal(assuranceDenial(null, false), null);
  assert.equal(assuranceDenial("aal2", true), null);
  const denied = assuranceDenial("aal1", true);
  assert.equal(denied?.status, 403);
  assert.equal(denied?.code, "mfa_required");
  assert.equal(assuranceDenial(null, true)?.code, "mfa_required");
  assert.equal(assuranceDenial("aal1", true, { allowLowAssurance: true }), null);
});

test("terms: not accepted is terms_required with the versions and where to accept", () => {
  const versions = { terms: "2026-12-08", privacy: "2026-12-08" };
  assert.equal(termsDenial(true, versions), null);
  assert.equal(termsDenial(null, versions), null, "a failed lookup lets it through, like the proxy");
  assert.equal(termsDenial(false, versions, { allowTermsPending: true }), null);
  assert.deepEqual(termsDenial(false, versions), {
    status: 403,
    code: "terms_required",
    error: "Please accept the updated Terms of Service and Privacy Policy to continue.",
    termsVersion: "2026-12-08",
    privacyVersion: "2026-12-08",
    acceptAt: TERMS_ACCEPT_PATH,
  });
  assert.equal(TERMS_ACCEPT_PATH, "/api/account/terms");
});
