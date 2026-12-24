// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { appealReasonProblem, appealStatusLabel, decisionLabel, isAppealType, sortDecisions } from "../src/appeals.ts";
import {
  isSeriesSlug,
  nextSeriesPart,
  orderSeriesParts,
  seriesNavHeading,
  seriesNeighbours,
  seriesPartLabel,
  seriesPartsLabel,
  showsAddPart,
  summariseThreads,
  threadChipLabel,
  threadPickerLine,
  uniqueSeriesSlug,
} from "../src/series.ts";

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

test("threads: parts in order, neighbours", () => {
  const rows = [
    { id: "c", title: null, series_position: null, published_at: "2026-05-03T00:00:00Z", created_at: "2026-05-03" },
    { id: "b", title: "Two", series_position: 2, published_at: "2026-05-02T00:00:00Z", created_at: "2026-05-02" },
    { id: "a", title: "One", series_position: 1, published_at: "2026-05-01T00:00:00Z", created_at: "2026-05-01" },
  ];
  const ordered = orderSeriesParts(rows);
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

test("next part: after the highest, never below the count", () => {
  assert.equal(nextSeriesPart([]), 1);
  assert.equal(nextSeriesPart([1, 2, 3]), 4);
  assert.equal(nextSeriesPart([null, null]), 3);
  assert.equal(nextSeriesPart([1, 7]), 8);
});

test("your threads: newest first, parts up, next part past scheduled ones", () => {
  const row = (slug, title, pos, state, at) => ({
    series_slug: slug,
    series_title: title,
    series_position: pos,
    is_draft: state !== "live",
    scheduled_for: state === "scheduled" ? "2027-01-01T00:00:00Z" : null,
    published_at: state === "live" ? at : null,
    created_at: at,
  });
  const list = summariseThreads([
    row("nights", "Nights", 1, "live", "2026-12-01T00:00:00Z"),
    row("nights", "Nights", 2, "live", "2026-12-10T00:00:00Z"),
    row("nights", "Nights", 3, "scheduled", "2026-12-11T00:00:00Z"),
    row("nights", "Nights", null, "draft", "2026-12-12T00:00:00Z"),
    row("salt", "Salt", 1, "live", "2026-12-20T00:00:00Z"),
    row("only-draft", "Only a draft", null, "draft", "2026-11-01T00:00:00Z"),
    row(null, null, null, "live", "2026-12-21T00:00:00Z"),
  ]);
  assert.deepEqual(list.map((t) => t.slug), ["salt", "nights", "only-draft"]);
  const nights = list[1];
  assert.equal(nights.parts, 2);
  assert.equal(nights.nextPart, 4, "steps past the scheduled part 3");
  assert.equal(nights.lastAt, "2026-12-10T00:00:00Z");
  assert.deepEqual(list[2], { slug: "only-draft", title: "Only a draft", parts: 0, lastAt: "2026-11-01T00:00:00Z", nextPart: 1 });
  const now = new Date("2026-12-12T00:00:00Z");
  assert.equal(threadPickerLine(nights, now), "2 parts · last 2d ago · Part 4 next");
  assert.equal(threadPickerLine({ parts: 1, lastAt: null, nextPart: 2 }, now), "1 part · Part 2 next");
  assert.equal(threadChipLabel("Nights", 4), "Nights · Part 4");
  assert.equal(threadChipLabel("Nights", null), "Nights");
});

test("a new thread never takes an old thread's slug", () => {
  assert.equal(uniqueSeriesSlug("nights", []), "nights");
  assert.equal(uniqueSeriesSlug("nights", ["nights"]), "nights-2");
  assert.equal(uniqueSeriesSlug("nights", ["nights", "nights-2", "nights-3"]), "nights-4");
  assert.equal(isSeriesSlug(uniqueSeriesSlug("x".repeat(200), ["x".repeat(190)])), true);
});

test("Add part N: only the writer, only on the latest part", () => {
  const base = { authorId: "me", orderedIds: ["a", "b", "c"] };
  assert.equal(showsAddPart({ ...base, viewerId: "me", postId: "c" }), true);
  assert.equal(showsAddPart({ ...base, viewerId: "me", postId: "b" }), false);
  assert.equal(showsAddPart({ ...base, viewerId: "you", postId: "c" }), false);
  assert.equal(showsAddPart({ ...base, viewerId: null, postId: "c" }), false);
});
