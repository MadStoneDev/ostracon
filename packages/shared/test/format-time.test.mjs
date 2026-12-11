// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { formatPostTime } from "../src/format-time.ts";

test("a post's time is short, with no 'ago' (Feed.dc.html)", () => {
  const now = new Date(2026, 11, 11, 12, 0, 0);
  const ago = (s) => new Date(now.getTime() - s * 1000);
  assert.equal(formatPostTime(ago(5), now), "5s");
  assert.equal(formatPostTime(ago(12 * 60), now), "12m");
  assert.equal(formatPostTime(ago(3 * 3600), now), "3h");
  assert.equal(formatPostTime(ago(2 * 86400), now), "2d");
  assert.equal(formatPostTime(new Date(2026, 11, 1), now), "01 Dec");
  assert.equal(formatPostTime(new Date(2025, 0, 9), now), "09 Jan 2025");
});
