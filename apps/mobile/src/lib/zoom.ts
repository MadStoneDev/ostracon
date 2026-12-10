/**
 * The full-screen image viewer's maths (src/components/ImageViewer.tsx):
 * pinch to zoom between 1x and 4x, pan only as far as the image reaches,
 * double tap to zoom in or back out. Pure, for `node --test`.
 */

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
/** Double tap zooms to this. */
export const DOUBLE_TAP_SCALE = 2.5;
/** Two taps within this many milliseconds are a double tap. */
export const DOUBLE_TAP_MS = 280;

export type Point = { x: number; y: number };

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The scale a pinch gives: where it started, times how far the fingers spread. */
export function pinchScale(startScale: number, startDistance: number, nowDistance: number): number {
  if (startDistance <= 0) return clampScale(startScale);
  return clampScale(startScale * (nowDistance / startDistance));
}

/**
 * How far the zoomed image may move from the centre on one axis: half of
 * what sticks out past the screen (nothing at 1x).
 */
export function maxPan(size: number, scale: number): number {
  return Math.max(0, (size * scale - size) / 2);
}

export function clampPan(offset: Point, scale: number, box: { width: number; height: number }): Point {
  const mx = maxPan(box.width, scale);
  const my = maxPan(box.height, scale);
  return { x: Math.min(mx, Math.max(-mx, offset.x)), y: Math.min(my, Math.max(-my, offset.y)) };
}

/** Double tap: zoomed in goes back to 1x; at 1x zooms in. */
export function doubleTapScale(scale: number): number {
  return scale > MIN_SCALE + 0.01 ? MIN_SCALE : DOUBLE_TAP_SCALE;
}

/** At (about) 1x, a swipe down closes the viewer; zoomed in, it pans. */
export function canSwipeToClose(scale: number): boolean {
  return scale <= MIN_SCALE + 0.01;
}

/** The viewer's accessible name: the alt text, or what the image is. */
export function imageLabel(alt: string | null | undefined, fallback: string): string {
  const a = (alt ?? "").trim();
  return a || fallback;
}
