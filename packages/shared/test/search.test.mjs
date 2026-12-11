// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  nothingFound,
  excerptAround,
  highlightParts,
  htmlToPlainText,
  ilikePattern,
  normaliseQuery,
  parseSearchTab,
  searchTerms,
} from "../src/search.ts";

test("tabs: All by default, old 'users' is People", () => {
  assert.equal(parseSearchTab(undefined), "all");
  assert.equal(parseSearchTab("users"), "people");
  assert.equal(parseSearchTab("stories"), "stories");
  assert.equal(parseSearchTab("nope"), "all");
});

test("queries are tidied and patterns can't break the filter", () => {
  assert.equal(normaliseQuery("  #lighthouse   keeper "), "lighthouse keeper");
  assert.equal(normaliseQuery("x".repeat(200)).length, 100);
  assert.equal(ilikePattern("50%_off,(now)"), "%50__off__now_%");
  assert.equal(ilikePattern("a\\b*c\"d"), "%a_b_c_d%");
});

test("matched words are highlighted, case-insensitively", () => {
  assert.deepEqual(highlightParts("Walked to the old Lighthouse at dawn", "lighthouse"), [
    { text: "Walked to the old ", match: false },
    { text: "Lighthouse", match: true },
    { text: " at dawn", match: false },
  ]);
  const parts = highlightParts("the old lighthouse keeper", "lighthouse keeper");
  assert.deepEqual(parts.filter((p) => p.match).map((p) => p.text), ["lighthouse keeper"]);
  const words = highlightParts("keeper of the lighthouse", "lighthouse keeper");
  assert.deepEqual(words.filter((p) => p.match).map((p) => p.text), ["keeper", "lighthouse"]);
  // The query is literal text, not a pattern.
  assert.deepEqual(highlightParts("a.b", ".").filter((p) => p.match).map((p) => p.text), ["."]);
  assert.deepEqual(highlightParts("ab", "."), [{ text: "ab", match: false }]);
  assert.deepEqual(searchTerms("a"), ["a"]);
});

test("post HTML becomes plain text; excerpts keep the match in view", () => {
  assert.equal(htmlToPlainText("<p>Hello&nbsp;<b>there</b></p><p>friend &amp; co</p>"), "Hello there friend & co");
  const long = `${"word ".repeat(80)}lighthouse ${"tail ".repeat(80)}`;
  const ex = excerptAround(long, "lighthouse", 80);
  assert.match(ex, /lighthouse/);
  assert.ok(ex.startsWith("…") && ex.endsWith("…"));
  assert.ok(ex.length <= 84);
  assert.equal(excerptAround("short text", "x"), "short text");
});

test("nothing found names the tab", () => {
  assert.equal(nothingFound("lamp", "all"), "Nothing found for “lamp”.");
  assert.equal(nothingFound("lamp", "people"), "Nothing found for “lamp” in People.");
});
