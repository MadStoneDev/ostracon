/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { canUse, NO_ENTITLEMENTS, parseEntitlements } from "./entitlements.ts";

test("supporters get their perks; everyone else none", () => {
  const plus = parseEntitlements({ plus: true, features: ["schedule"] });
  assert.deepEqual(plus, { plus: true, features: ["schedule"] });
  assert.equal(canUse(plus, "schedule"), true);
  const free = parseEntitlements({ plus: false, features: [] });
  assert.equal(canUse(free, "schedule"), false);
});

test("odd answers mean no perks", () => {
  assert.deepEqual(parseEntitlements(null), NO_ENTITLEMENTS);
  assert.deepEqual(parseEntitlements({ plus: "yes", features: "schedule" }), NO_ENTITLEMENTS);
  assert.deepEqual(parseEntitlements({ plus: true, features: ["schedule", 3] }).features, ["schedule"]);
});
