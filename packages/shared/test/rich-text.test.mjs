// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { POST_FORMATS, formatMarker, spoilerPattern, splitSpoilers } from "../src/rich-text.ts";

test("the formatting bar: bold, italic, strikethrough, spoiler", () => {
  assert.deepEqual(POST_FORMATS.map((f) => f.key), ["bold", "italic", "strike", "spoiler"]);
  assert.equal(formatMarker("bold"), "**");
  assert.equal(formatMarker("spoiler"), "||");
});

test("spoilers split out of text, bars removed", () => {
  assert.deepEqual(splitSpoilers("a ||b c|| d"), [
    { text: "a ", spoiler: false },
    { text: "b c", spoiler: true },
    { text: " d", spoiler: false },
  ]);
  assert.deepEqual(splitSpoilers("||x||||y||"), [
    { text: "x", spoiler: true },
    { text: "y", spoiler: true },
  ]);
  assert.deepEqual(splitSpoilers("no spoilers"), [{ text: "no spoilers", spoiler: false }]);
  // Empty bars and bars around a line break aren't spoilers.
  assert.deepEqual(splitSpoilers("||||"), [{ text: "||||", spoiler: false }]);
  assert.deepEqual(splitSpoilers("||\nx||"), [{ text: "||\nx||", spoiler: false }]);
});

test("the pattern is the web's (a fresh regex each time)", () => {
  const a = spoilerPattern();
  a.exec("||x||");
  assert.equal(spoilerPattern().lastIndex, 0);
  assert.equal("say ||hi|| now".replace(spoilerPattern(), "[$1]"), "say [hi] now");
});
