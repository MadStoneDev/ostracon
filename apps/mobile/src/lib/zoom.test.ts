/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DOUBLE_TAP_SCALE,
  MAX_SCALE,
  canSwipeToClose,
  clampPan,
  clampScale,
  distance,
  doubleTapScale,
  imageLabel,
  maxPan,
  midpoint,
  pinchScale,
} from "./zoom.ts";

test("pinch: scales with the fingers' spread, 1x to 4x", () => {
  assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.deepEqual(midpoint({ x: 0, y: 0 }, { x: 10, y: 4 }), { x: 5, y: 2 });
  assert.equal(pinchScale(1, 100, 200), 2);
  assert.equal(pinchScale(2, 100, 50), 1);
  assert.equal(pinchScale(1, 100, 10), 1);
  assert.equal(pinchScale(3, 100, 1000), MAX_SCALE);
  assert.equal(pinchScale(2, 0, 100), 2);
  assert.equal(clampScale(Number.NaN), 1);
});

test("pan: only as far as the zoomed image reaches", () => {
  assert.equal(maxPan(400, 1), 0);
  assert.equal(maxPan(400, 2), 200);
  assert.deepEqual(clampPan({ x: 500, y: -500 }, 2, { width: 400, height: 800 }), { x: 200, y: -400 });
  assert.deepEqual(clampPan({ x: 30, y: 30 }, 1, { width: 400, height: 800 }), { x: 0, y: 0 });
});

test("double tap and swipe down", () => {
  assert.equal(doubleTapScale(1), DOUBLE_TAP_SCALE);
  assert.equal(doubleTapScale(2), 1);
  assert.equal(canSwipeToClose(1), true);
  assert.equal(canSwipeToClose(1.5), false);
  assert.equal(imageLabel("  Two gulls ", "Photo"), "Two gulls");
  assert.equal(imageLabel(null, "Photo"), "Photo");
});
