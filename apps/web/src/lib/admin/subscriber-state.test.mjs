// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { currentSubscription, isStaffGrant, subscriberState } from "./subscriber-state.ts";

test("subscription rows map to the admin's three lists", () => {
  assert.equal(subscriberState({ status: "active" }), "active");
  assert.equal(subscriberState({ status: "active", cancel_at: "2027-01-01T00:00:00Z" }), "cancelling");
  assert.equal(subscriberState({ status: "cancelled" }), "cancelled");
  assert.equal(subscriberState({ status: "expired" }), "cancelled");
  assert.equal(subscriberState({ status: "past_due" }), "failed_payment");
  assert.equal(subscriberState({ status: "paused" }), "failed_payment");
  assert.equal(subscriberState({ status: null }), "other");
});

test("a period that's over has ended; a grant by staff has no Stripe ids", () => {
  const now = new Date("2026-12-19T00:00:00Z");
  assert.equal(subscriberState({ status: "active", current_period_end: "2026-12-18T00:00:00Z" }, now), "cancelled");
  assert.equal(subscriberState({ status: "active", current_period_end: "2026-12-20T00:00:00Z" }, now), "active");
  assert.equal(isStaffGrant({ status: "active" }), true);
  assert.equal(isStaffGrant({ status: "active", stripe_subscription_id: "sub_1" }), false);
});

test("someone's current subscription: a live paid one, then a live grant, then the newest", () => {
  const paid = { status: "active", stripe_subscription_id: "sub_1" };
  const grant = { status: "active" };
  const over = { status: "cancelled" };
  assert.equal(currentSubscription([grant, paid]), paid);
  assert.equal(currentSubscription([over, grant]), grant);
  assert.equal(currentSubscription([over]), over);
  assert.equal(currentSubscription([]), null);
});
