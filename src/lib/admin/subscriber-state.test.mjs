// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { subscriberState } from "./subscriber-state.ts";

test("subscription rows map to the admin's three lists", () => {
  assert.equal(subscriberState({ status: "active" }), "active");
  assert.equal(subscriberState({ status: "active", cancel_at: "2027-01-01T00:00:00Z" }), "cancelling");
  assert.equal(subscriberState({ status: "cancelled" }), "cancelled");
  assert.equal(subscriberState({ status: "expired" }), "cancelled");
  assert.equal(subscriberState({ status: "past_due" }), "failed_payment");
  assert.equal(subscriberState({ status: "paused" }), "failed_payment");
  assert.equal(subscriberState({ status: null }), "other");
});
