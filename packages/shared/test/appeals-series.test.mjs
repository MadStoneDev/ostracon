// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { appealReasonProblem, appealStatusLabel, decisionLabel, isAppealType, sortDecisions } from "../src/appeals.ts";
import { isSeriesSlug, orderSeriesParts, seriesNavHeading, seriesNeighbours, seriesPartLabel, seriesPartsLabel } from "../src/series.ts";

test("appeals: 20 to 1,000 characters after trimming", () => {
  assert.match(appealReasonProblem("too short"), /between 20 and 1000/);
  assert.match(appealReasonProblem(`   ${"x".repeat(19)}   `), /between/);
  assert.equal(appealReasonProblem("x".repeat(20)), null);
  assert.equal(appealReasonProblem("x".repeat(1000)), null);
  assert.match(appealReasonProblem("x".repeat(1001)), /between/);
  assert.match(appealReasonProblem(undefined), /between/);
});

test("appeals: types, labels, order", () => {
  assert.equal(isAppealType("flag"), true);
  assert.equal(isAppealType("report"), true);
  assert.equal(isAppealType("warning"), false);
  assert.equal(decisionLabel("report"), "Decision on your account");
  assert.equal(decisionLabel("flag", null), 'Decision on your post "Untitled post"');
  assert.equal(appealStatusLabel("pending"), "Waiting for review");
  assert.equal(appealStatusLabel("approved"), "Approved");
  const d = (id, resolvedAt) => ({ id, resolvedAt });
  assert.deepEqual(sortDecisions([d("a", "2026-01-01"), d("b", "2026-05-01")]).map((x) => x.id), ["b", "a"]);
});

test("threads: parts in order, scheduled ones hidden, neighbours", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const rows = [
    { id: "c", title: null, series_position: null, published_at: "2026-05-03T00:00:00Z", created_at: "2026-05-03" },
    { id: "b", title: "Two", series_position: 2, published_at: "2026-05-02T00:00:00Z", created_at: "2026-05-02" },
    { id: "a", title: "One", series_position: 1, published_at: "2026-05-01T00:00:00Z", created_at: "2026-05-01" },
    { id: "z", title: "Later", series_position: 3, published_at: "2026-07-01T00:00:00Z", created_at: "2026-05-04" },
  ];
  const ordered = orderSeriesParts(rows, now);
  assert.deepEqual(ordered.map((p) => p.id), ["a", "b", "c"]);
  const n = seriesNeighbours(ordered, "b");
  assert.equal(n.index, 1);
  assert.equal(n.prev.id, "a");
  assert.equal(n.next.id, "c");
  assert.equal(seriesNeighbours(ordered, "a").prev, null);
  assert.equal(seriesNeighbours(ordered, "c").next, null);
  assert.equal(seriesNeighbours(ordered, "zz").next, null);
  assert.equal(seriesPartLabel(n.next), "Part —");
  assert.equal(seriesPartLabel(n.prev), "One");
  assert.equal(seriesPartsLabel(1), "1 part");
  assert.equal(seriesNavHeading(2, 3), "Part 2 · 3 posts");
  assert.equal(seriesNavHeading(null, 1), "Part of · 1 post");
});

test("thread slugs", () => {
  assert.equal(isSeriesSlug("night-shifts"), true);
  assert.equal(isSeriesSlug("Night"), false);
  assert.equal(isSeriesSlug("a--b"), false);
  assert.equal(isSeriesSlug("x".repeat(201)), false);
});
