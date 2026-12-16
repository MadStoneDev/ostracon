// Run with: npm test
// F.31: the landing page, /info and the store listing describe Ostracon in
// the same words (src/lib/about.ts), without "fragments", and with an
// everyday post beside a vent and a serial story.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { ABOUT_AGE, ABOUT_EXAMPLES, ABOUT_SUMMARY, ABOUT_WAYS } from "./about.ts";
import { PLUS_ON_SALE } from "./plus.ts";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
/** STORE.md's description as one line: quote markers and wrapping removed. */
const storeText = read("../../../../docs/mobile/STORE.md")
  .split("\n")
  .map((l) => l.replace(/^\s*>\s?/, ""))
  .join(" ")
  .replace(/\s+/g, " ");

test("the store listing uses the landing page's description", () => {
  assert.ok(storeText.includes(ABOUT_SUMMARY), "summary");
  assert.ok(storeText.includes(ABOUT_AGE), "age");
  for (const way of ABOUT_WAYS) assert.ok(storeText.includes(way.body), way.label);
});

test("landing and /info use the shared words; no fragments", () => {
  const landing = read("../app/page.tsx");
  const info = read("../app/info/page.tsx");
  for (const page of [landing, info]) {
    assert.match(page, /ABOUT_SUMMARY/);
    assert.match(page, /ABOUT_WAYS/);
    assert.match(page, /<ExamplePosts/);
    assert.doesNotMatch(page, /fragment/i);
  }
  for (const text of [ABOUT_SUMMARY, ...ABOUT_WAYS.map((w) => w.body), storeText]) {
    assert.doesNotMatch(text, /\bfragments?\b/i);
  }
  // Post is the label; vent stays as the invitation.
  assert.equal(ABOUT_WAYS[0].label, "Post");
  assert.match(ABOUT_WAYS[0].body, /^Share an update or vent\./);
});

test("an everyday post, a vent and a serial story", () => {
  assert.deepEqual(Object.keys(ABOUT_EXAMPLES), ["everyday", "vent", "serial"]);
  assert.match(ABOUT_EXAMPLES.vent.byline, /anonymously/);
  assert.match(ABOUT_EXAMPLES.serial.byline, /Chapter/);
});

test("no Ostracon+ prices on the landing page while it isn't on sale", () => {
  assert.equal(PLUS_ON_SALE, false);
  const landing = read("../app/page.tsx");
  assert.doesNotMatch(landing, /PLUS_PRICES|A\$/);
});
