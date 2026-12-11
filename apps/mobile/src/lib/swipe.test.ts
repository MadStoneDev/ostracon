/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closesLeftOnRelease,
  closesOnRelease,
  DRAWER_EDGE,
  DRAWER_SWIPE_DISTANCE,
  isEdgeSwipeOpen,
  isSwipeDown,
  isSwipeLeft,
  isSwipeSideways,
  opensOnRelease,
  sidewaysStep,
  SWIPE_CLOSE_DISTANCE,
} from "./swipe.ts";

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

test("the drawer opens only from a sideways swipe that starts at the left edge", () => {
  assert.equal(isEdgeSwipeOpen(4, 30, 2), true);
  assert.equal(isEdgeSwipeOpen(DRAWER_EDGE + 1, 30, 2), false, "away from the edge: the screen's own swipes");
  assert.equal(isEdgeSwipeOpen(4, 30, 40), false, "a scroll");
  assert.equal(isEdgeSwipeOpen(4, -30, 0), false, "leftwards");
  assert.equal(isEdgeSwipeOpen(4, 5, 0), false, "a tap's jitter");
});

test("letting go opens or closes the drawer after a long drag or a flick", () => {
  assert.equal(opensOnRelease(DRAWER_SWIPE_DISTANCE, 0), true);
  assert.equal(opensOnRelease(30, 0.9), true);
  assert.equal(opensOnRelease(30, 0.1), false);
  assert.equal(isSwipeLeft(-30, 4), true);
  assert.equal(isSwipeLeft(-30, 40), false);
  assert.equal(isSwipeLeft(30, 0), false);
  assert.equal(closesLeftOnRelease(-DRAWER_SWIPE_DISTANCE, 0), true);
  assert.equal(closesLeftOnRelease(-30, -0.9), true);
  assert.equal(closesLeftOnRelease(-30, 0), false);
  assert.equal(closesLeftOnRelease(30, -2), false);
});

test("sideways swipes move through a set of photos (F.25)", () => {
  assert.equal(isSwipeSideways(40, 5), true);
  assert.equal(isSwipeSideways(5, 40), false);
  assert.equal(sidewaysStep(-80, 0), 1);
  assert.equal(sidewaysStep(80, 0), -1);
  assert.equal(sidewaysStep(-30, -0.8), 1);
  assert.equal(sidewaysStep(-30, 0), 0);
});
