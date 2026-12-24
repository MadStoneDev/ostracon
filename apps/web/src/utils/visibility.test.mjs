// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { canViewByVisibility } from "./visibility.ts";

test("an archived post (its community was deleted) is its writer's only (G.2)", () => {
  // Someone who follows the writer, and is followed back.
  const close = { followingIds: new Set(["ada"]), mutualIds: new Set(["ada"]) };
  assert.equal(canViewByVisibility("archived", "ada", "ada", close), true);
  assert.equal(canViewByVisibility("archived", "ada", "ben", close), false);
  assert.equal(canViewByVisibility("archived", "ada", null, close), false);
  assert.equal(canViewByVisibility("mutuals", "ada", "ben", close), true);
});
