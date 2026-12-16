// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { PLUS_FEATURES, entitlementsFor, isActiveSupport, schedulesPost } from "./entitlements.ts";

const now = new Date("2026-12-09T12:00:00Z");

test("supporters: active or past due, with the period not over", () => {
  assert.equal(isActiveSupport([{ status: "active", current_period_end: "2026-12-20T00:00:00Z" }], now), true);
  assert.equal(isActiveSupport([{ status: "past_due", current_period_end: "2026-12-10T00:00:00Z" }], now), true);
  assert.equal(isActiveSupport([{ status: "active", current_period_end: null }], now), true);
  assert.equal(isActiveSupport([{ status: "active", current_period_end: "2026-12-01T00:00:00Z" }], now), false);
  assert.equal(isActiveSupport([{ status: "cancelled", current_period_end: "2026-12-20T00:00:00Z" }], now), false);
  assert.equal(isActiveSupport([], now), false);
});

test("entitlements: supporters get every perk, others none", () => {
  assert.deepEqual(entitlementsFor(true), { plus: true, features: [...PLUS_FEATURES] });
  assert.deepEqual(entitlementsFor(false), { plus: false, features: [] });
  assert.ok(PLUS_FEATURES.includes("schedule"));
  // F.31: Your stats is a perk; story covers are free and never listed.
  assert.ok(PLUS_FEATURES.includes("stats"));
  assert.ok(!PLUS_FEATURES.some((f) => /cover/.test(f)));
});

test("scheduling means a new time in the future", () => {
  assert.equal(schedulesPost(null, null, now), false);
  assert.equal(schedulesPost("not a date", null, now), false);
  assert.equal(schedulesPost("2026-12-09T11:00:00Z", null, now), false, "the past publishes now");
  assert.equal(schedulesPost("2026-12-09T12:00:30Z", null, now), false, "a minute's grace for clocks");
  assert.equal(schedulesPost("2026-12-10T09:00:00Z", null, now), true);
  // Keeping the time it already had isn't scheduling again (a lapsed supporter editing).
  assert.equal(schedulesPost("2026-12-10T09:00:00.000Z", "2026-12-10T09:00:00+00:00", now), false);
  assert.equal(schedulesPost("2026-12-11T09:00:00Z", "2026-12-10T09:00:00+00:00", now), true);
});
