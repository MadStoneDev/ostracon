// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { isAuthorizedCron } from "./cron-auth.ts";

test("cron routes need the exact bearer secret", () => {
  assert.equal(isAuthorizedCron("Bearer s3cret-value", "s3cret-value"), true);
  assert.equal(isAuthorizedCron("Bearer s3cret-valuX", "s3cret-value"), false);
  assert.equal(isAuthorizedCron("s3cret-value", "s3cret-value"), false);
  assert.equal(isAuthorizedCron(null, "s3cret-value"), false);
});

test("no secret configured: everything refused", () => {
  assert.equal(isAuthorizedCron("Bearer undefined", undefined), false);
  assert.equal(isAuthorizedCron("Bearer ", ""), false);
});
