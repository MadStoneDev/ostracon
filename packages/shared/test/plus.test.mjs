// Run with: npm test --workspace packages/shared
// Ostracon+ perks (G.1): the rules and words both apps share.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCollectionName, collectionCountLabel } from "../src/collections.ts";
import { PLUS_PERKS } from "../src/plus-perks.ts";
import { shownProfileColour } from "../src/profile-colours.ts";
import { DEFAULT_READER_STYLE, shownReaderStyle } from "../src/reader-style.ts";
import { scheduledTimeLabel } from "../src/scheduled.ts";
import { chapterBar, completionLabel, countOrNull, publicCount, statLabel } from "../src/story-stats.ts";
import { notificationHref, notificationIconName, systemNotificationText } from "../src/notifications.ts";

test("colours and reader styles only show for supporters, and only ones we know", () => {
  assert.equal(shownProfileColour("dusk", true), "dusk");
  assert.equal(shownProfileColour("dusk", false), null);
  assert.equal(shownProfileColour("neon", true), null);
  assert.deepEqual(shownReaderStyle({ theme: "sepia", font: "literata" }, true), { theme: "sepia", font: "literata" });
  assert.deepEqual(shownReaderStyle({ theme: "sepia", font: "literata" }, false), DEFAULT_READER_STYLE);
  assert.deepEqual(shownReaderStyle({ theme: "nope", font: null }, true), DEFAULT_READER_STYLE);
});

test("collection names: one tidy line, 1 to 40 characters", () => {
  assert.equal(cleanCollectionName("  Rainy \n days "), "Rainy days");
  assert.equal(cleanCollectionName("   "), null);
  assert.equal(cleanCollectionName("x".repeat(41)), null);
  assert.equal(cleanCollectionName(7), null);
  assert.equal(collectionCountLabel(1), "1 saved");
});

test("stats: nothing under 5 is ever a number", () => {
  for (const n of [null, undefined, 0, 1, 4]) assert.equal(statLabel(n), "Fewer than 5");
  assert.equal(statLabel(5), "5");
  assert.equal(statLabel(1204), "1,204");
  assert.equal(completionLabel({ completion: null }), "Fewer than 5");
  assert.equal(completionLabel({ completion: 62 }), "62%");
  const stats = { chapters: [{ readers: 20 }, { readers: 5 }, { readers: null }] };
  assert.deepEqual(stats.chapters.map((c) => chapterBar(stats, c.readers)), [100, 25, 0]);
  assert.equal(chapterBar({ chapters: [{ readers: null }] }, null), 0);
});

test("scheduled times: the day and time, or soon", () => {
  const now = new Date(2026, 11, 19, 12, 0);
  assert.match(scheduledTimeLabel(new Date(2026, 11, 20, 9, 5).toISOString(), now, "en-AU"), /Sun.*20.*Dec.*9:05/);
  assert.match(scheduledTimeLabel(new Date(2027, 0, 2, 9, 0).toISOString(), now, "en-AU"), /2027/);
  assert.equal(scheduledTimeLabel(new Date(2026, 11, 19, 11, 0).toISOString(), now), "Going up soon");
  assert.equal(scheduledTimeLabel("nope", now), "");
});

test("a deleted community's scheduled post: what happened, and the draft", () => {
  const n = { type: "scheduled_community_deleted", fragment_id: "p1" };
  assert.match(systemNotificationText(n.type), /back in your drafts because its community was deleted/);
  assert.equal(notificationHref(n), "/post/p1/edit");
  assert.equal(notificationIconName(n.type), "users");
});

test("perks: each one is listed once and says where it is; covers aren't a perk", () => {
  const features = PLUS_PERKS.map((p) => p.feature);
  assert.equal(new Set(features).size, features.length);
  assert.ok(PLUS_PERKS.every((p) => p.title && p.where));
  assert.ok(!PLUS_PERKS.some((p) => /cover/i.test(p.title)));
});

test("public counts: under 5 is never sent or shown (G.2)", () => {
  for (const n of [null, undefined, 0, 4]) {
    assert.equal(countOrNull(n), null);
    assert.equal(publicCount(n), "Fewer than 5");
  }
  assert.equal(countOrNull(5), 5);
  assert.equal(publicCount(5), "5");
});
