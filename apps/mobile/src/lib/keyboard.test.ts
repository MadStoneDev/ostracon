import { test } from "node:test";
import assert from "node:assert/strict";
import { keyboardOverlap, revealOffset } from "./keyboard.ts";

test("overlap: the part of a view under the keyboard", () => {
  assert.equal(keyboardOverlap(844, 508), 336);
  assert.equal(keyboardOverlap(500, 508), 0, "already above it (Android resizing the window)");
  assert.equal(keyboardOverlap(844, null), 0, "no keyboard");
  assert.equal(keyboardOverlap(844, 844), 0, "closed: its top is the bottom of the screen");
});

test("reveal: scroll a covered field up into view, with room below it", () => {
  // Visible 100..500; a field at 520..564 needs 564 + 24 - 500 = 88 more.
  assert.equal(revealOffset({ fieldTop: 520, fieldBottom: 564, viewTop: 100, viewBottom: 500, offset: 200 }), 288);
  // Already visible: nothing to do.
  assert.equal(revealOffset({ fieldTop: 300, fieldBottom: 344, viewTop: 100, viewBottom: 500, offset: 200 }), null);
  // Above the visible area: scroll back to it.
  assert.equal(revealOffset({ fieldTop: 60, fieldBottom: 104, viewTop: 100, viewBottom: 500, offset: 200 }), 136);
  // Never above the start.
  assert.equal(revealOffset({ fieldTop: 0, fieldBottom: 44, viewTop: 100, viewBottom: 500, offset: 20 }), 0);
});

test("reveal: a field taller than the visible area shows from its top", () => {
  assert.equal(revealOffset({ fieldTop: 450, fieldBottom: 1200, viewTop: 100, viewBottom: 500, offset: 0 }), 326);
  assert.equal(revealOffset({ fieldTop: 150, fieldBottom: 1200, viewTop: 100, viewBottom: 500, offset: 0 }), null);
  assert.equal(revealOffset({ fieldTop: 0, fieldBottom: 0, viewTop: 0, viewBottom: 0, offset: 0 }), null);
});
