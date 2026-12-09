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

export function closesOnRelease(dy: number, vy: number): boolean {
  return dy >= SWIPE_CLOSE_DISTANCE || (dy > 24 && vy >= SWIPE_CLOSE_VELOCITY);
}
