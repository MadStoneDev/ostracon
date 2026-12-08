// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { API_MIN_AGE, ageOn, apiAccessDenial, isAppRequest } from "./api-access.ts";
import { MIN_AGE } from "../utils/age.ts";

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
