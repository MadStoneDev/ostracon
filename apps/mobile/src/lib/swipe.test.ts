/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { closesOnRelease, isSwipeDown, SWIPE_CLOSE_DISTANCE } from "./swipe.ts";

test("only a mostly vertical drag downwards is a swipe down", () => {
  assert.equal(isSwipeDown(0, 20), true);
  assert.equal(isSwipeDown(5, 20), true);
  assert.equal(isSwipeDown(0, 4), false, "a tap's jitter");
  assert.equal(isSwipeDown(0, -40), false, "upwards");
  assert.equal(isSwipeDown(40, 30), false, "sideways");
});

test("a long drag or a quick flick closes; a short slow one springs back", () => {
  assert.equal(closesOnRelease(SWIPE_CLOSE_DISTANCE, 0), true);
  assert.equal(closesOnRelease(40, 1.2), true);
  assert.equal(closesOnRelease(40, 0.1), false);
  assert.equal(closesOnRelease(10, 2), false);
});
