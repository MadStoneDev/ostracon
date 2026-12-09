// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  READER_TEXT_PX,
  nextReaderTextSize,
  parseReaderTextSize,
} from "../src/reader-text-size.ts";

test("stored sizes are read back, anything else is Medium", () => {
  assert.equal(parseReaderTextSize("l"), "l");
  assert.equal(parseReaderTextSize("s"), "s");
  assert.equal(parseReaderTextSize(null), "m");
  assert.equal(parseReaderTextSize("huge"), "m");
});

test("Aa cycles small, medium, large", () => {
  assert.equal(nextReaderTextSize("s"), "m");
  assert.equal(nextReaderTextSize("m"), "l");
  assert.equal(nextReaderTextSize("l"), "s");
});

test("sizes grow and the body stays at least 17px", () => {
  assert.ok(READER_TEXT_PX.s >= 17);
  assert.ok(READER_TEXT_PX.s < READER_TEXT_PX.m && READER_TEXT_PX.m < READER_TEXT_PX.l);
});
