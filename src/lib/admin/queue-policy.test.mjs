// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ageMs,
  clipText,
  compareQueueItems,
  formatDuration,
  formatTarget,
  isOverdueForSummary,
  isQueueKind,
  isSuspensionHours,
  isTopPriority,
  slaLevel,
} from "./queue-policy.ts";

const H = 60 * 60 * 1000;

test("self-harm, worried, critical and threats are top priority", () => {
  assert.equal(isTopPriority({ reason: "self_harm" }), true);
  assert.equal(isTopPriority({ reason: "worried" }), true);
  assert.equal(isTopPriority({ reason: "spam", riskLevel: "critical" }), true);
  assert.equal(isTopPriority({ threats: 2 }), true);
  assert.equal(isTopPriority({ reason: "spam", riskLevel: "high" }), false);
  assert.equal(isTopPriority({ threats: 0 }), false);
  assert.equal(isTopPriority({}), false);
});

test("timer: amber at 12h, red at 20h", () => {
  assert.equal(slaLevel(0), "ok");
  assert.equal(slaLevel(11.99 * H), "ok");
  assert.equal(slaLevel(12 * H), "amber");
  assert.equal(slaLevel(19.99 * H), "amber");
  assert.equal(slaLevel(20 * H), "red");
  assert.equal(slaLevel(30 * H), "red");
});

test("timer text counts down to the 24h target, then counts over", () => {
  assert.equal(formatTarget(0), "24h 0m left");
  assert.equal(formatTarget(3 * H + 12 * 60000), "20h 48m left");
  assert.equal(formatTarget(27 * H + 5 * 60000), "3h 5m over");
  assert.equal(formatDuration(45 * 60000), "45m");
  assert.equal(formatDuration(50 * H), "2d 2h");
});

test("age is from created_at, never negative", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  assert.equal(ageMs("2026-12-08T10:00:00Z", now), 2 * H);
  assert.equal(ageMs("2026-12-08T13:00:00Z", now), 0);
  assert.equal(ageMs(null, now), 0);
  assert.equal(ageMs("not a date", now), 0);
});

test("queue order: top priority first, then oldest first", () => {
  const items = [
    { id: "new-normal", top: false, createdAt: "2026-12-08T10:00:00Z" },
    { id: "old-normal", top: false, createdAt: "2026-12-07T10:00:00Z" },
    { id: "new-top", top: true, createdAt: "2026-12-08T11:00:00Z" },
    { id: "old-top", top: true, createdAt: "2026-12-08T01:00:00Z" },
  ];
  assert.deepEqual(
    items.sort(compareQueueItems).map((i) => i.id),
    ["old-top", "new-top", "old-normal", "new-normal"],
  );
});

test("daily summary threshold is 20 hours", () => {
  assert.equal(isOverdueForSummary(19 * H), false);
  assert.equal(isOverdueForSummary(20 * H), true);
});

test("kinds and suspension lengths are fixed lists", () => {
  assert.equal(isQueueKind("dm_blocks"), true);
  assert.equal(isQueueKind("community"), true);
  assert.equal(isQueueKind("posts"), false);
  assert.equal(isSuspensionHours(24), true);
  assert.equal(isSuspensionHours(null), true);
  assert.equal(isSuspensionHours(5), false);
  assert.equal(isSuspensionHours("24"), false);
});

test("snippets are flattened and clipped", () => {
  assert.equal(clipText("  a\n\n b  "), "a b");
  assert.equal(clipText(""), null);
  assert.equal(clipText("x".repeat(200), 10), "xxxxxxxxx…");
});
