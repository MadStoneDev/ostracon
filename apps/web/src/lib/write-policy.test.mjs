// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { suspensionHasEnded, writeBlockReason } from "./write-policy.ts";

const now = new Date("2026-12-08T12:00:00Z");

test("active accounts may write", () => {
  assert.equal(writeBlockReason({ account_status: "active", suspended_until: null }, now), null);
  assert.equal(writeBlockReason({ account_status: null, suspended_until: null }, now), null);
});

test("no profile, banned, deactivated and suspended accounts may not", () => {
  assert.match(writeBlockReason(null, now), /profile/);
  assert.match(writeBlockReason({ account_status: "banned", suspended_until: null }, now), /banned/);
  assert.match(
    writeBlockReason({ account_status: "deactivated", suspended_until: null }, now),
    /deactivated/,
  );
  assert.match(
    writeBlockReason({ account_status: "suspended", suspended_until: null }, now),
    /suspended/,
  );
  assert.match(
    writeBlockReason({ account_status: "suspended", suspended_until: "2026-12-09T00:00:00Z" }, now),
    /suspended/,
  );
  assert.match(writeBlockReason({ account_status: "weird", suspended_until: null }, now), /can't/);
});

test("a suspension past its end time no longer blocks", () => {
  assert.equal(
    writeBlockReason({ account_status: "suspended", suspended_until: "2026-12-08T11:59:00Z" }, now),
    null,
  );
  assert.equal(suspensionHasEnded("2026-12-08T12:00:00Z", now), true);
  assert.equal(suspensionHasEnded(null, now), false);
  assert.equal(suspensionHasEnded("garbage", now), false);
});
