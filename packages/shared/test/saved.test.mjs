// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { savedCardText, savedCountLabel, savedMeta } from "../src/saved.ts";

const base = {
  title: null,
  excerpt: "The tide came in slowly over the flats that night.",
  contentWarning: null,
  author: { username: "ada", displayName: "Ada" },
  minutesToRead: 3,
  savedAt: "2026-12-04T10:00:00Z",
};

test("count label", () => {
  assert.equal(savedCountLabel(1), "1 post bookmarked");
  assert.equal(savedCountLabel(0), "0 posts bookmarked");
  assert.equal(savedCountLabel(12), "12 posts bookmarked");
});

test("card heading: the title, else the start of the text, else Untitled", () => {
  assert.equal(savedCardText({ ...base, title: "Tides" }).heading, "Tides");
  assert.equal(savedCardText(base).heading, base.excerpt.slice(0, 60));
  assert.equal(savedCardText({ ...base, excerpt: "" }).heading, "Untitled");
});

test("a content warning covers the text", () => {
  const card = savedCardText({ ...base, contentWarning: "grief" });
  assert.equal(card.covered, true);
  assert.equal(card.preview, "Content warning: grief");
  assert.ok(!card.heading.includes("tide"));
});

test("meta: name, minutes, when saved", () => {
  assert.equal(savedMeta(base, () => "4 Dec"), "Ada · 3 min · saved 4 Dec");
  assert.equal(savedMeta({ ...base, author: { username: "bo", displayName: null }, minutesToRead: 0 }, () => "4 Dec"), "@bo · saved 4 Dec");
  assert.equal(savedMeta({ ...base, author: null, savedAt: "nope" }, () => "x"), "3 min");
});
