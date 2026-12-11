/**
 * Swipe down to close a sheet or modal: when a drag counts as one, and when
 * letting go closes. Pure, for `node --test`; src/components/useSwipeDown.ts
 * wires it to a PanResponder (React Native's own, no native module).
 */

/** Points dragged down before letting go closes. */
export const SWIPE_CLOSE_DISTANCE = 80;
/** Points per millisecond: a quick flick closes from a shorter drag. */
export const SWIPE_CLOSE_VELOCITY = 0.6;

/** A mostly vertical drag downwards (sideways scrolls and taps stay theirs). */
export function isSwipeDown(dx: number, dy: number): boolean {
  return dy > 8 && dy > Math.abs(dx) * 1.5;
}

/** A sideways swipe (moving through a set of photos, F.25). */
export function isSwipeSideways(dx: number, dy: number): boolean {
  return Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.5;
}

/** Which way a sideways swipe moves on release: 1 next, -1 previous, 0 stay. */
export function sidewaysStep(dx: number, vx: number): -1 | 0 | 1 {
  if (dx <= -70 || (dx < -24 && vx <= -0.5)) return 1;
  if (dx >= 70 || (dx > 24 && vx >= 0.5)) return -1;
  return 0;
}

export function closesOnRelease(dy: number, vy: number): boolean {
  return dy >= SWIPE_CLOSE_DISTANCE || (dy > 24 && vy >= SWIPE_CLOSE_VELOCITY);
}

// ---------------------------------------------------------------------------
// The side drawer (src/components/Drawer.tsx): a swipe in from the left edge
// opens it, a swipe left closes it.

/** Points from the screen's left edge where a swipe right opens the drawer. */
export const DRAWER_EDGE = 24;
/** Points dragged (either way) before letting go opens or closes it. */
export const DRAWER_SWIPE_DISTANCE = 72;
/** Points per millisecond: a quick flick counts from a shorter drag. */
export const DRAWER_SWIPE_VELOCITY = 0.5;

/** A mostly sideways drag to the right that started at the left edge. */
export function isEdgeSwipeOpen(x0: number, dx: number, dy: number): boolean {
  return x0 <= DRAWER_EDGE && dx > 10 && dx > Math.abs(dy) * 1.5;
}

/** A mostly sideways drag to the left (on the open drawer). */
export function isSwipeLeft(dx: number, dy: number): boolean {
  return dx < -10 && -dx > Math.abs(dy) * 1.5;
}

/** Letting go of an edge swipe opens the drawer. */
export function opensOnRelease(dx: number, vx: number): boolean {
  return dx >= DRAWER_SWIPE_DISTANCE || (dx > 24 && vx >= DRAWER_SWIPE_VELOCITY);
}

/** Letting go of a swipe left on the drawer closes it. */
export function closesLeftOnRelease(dx: number, vx: number): boolean {
  return dx <= -DRAWER_SWIPE_DISTANCE || (dx < -24 && vx <= -DRAWER_SWIPE_VELOCITY);
}
