/**
 * Keeping fields clear of the keyboard (F.21): the arithmetic behind
 * src/components/Keyboard.tsx, pure for `node --test`. Everything is in
 * window coordinates (measureInWindow, and the keyboard's screenY: the same
 * origin on iOS and on edge-to-edge Android).
 */

/** How much of a view the keyboard covers: its bottom below the keyboard's top. */
export function keyboardOverlap(viewBottom: number, keyboardTop: number | null): number {
  if (keyboardTop === null || !Number.isFinite(keyboardTop)) return 0;
  return Math.max(0, Math.round(viewBottom - keyboardTop));
}

/** Room left between a field and the keyboard (its buttons, the next line). */
export const REVEAL_MARGIN = 24;

/**
 * Where to scroll so a field shows inside a scroll view's visible area, or
 * null when it already does. A field taller than the area shows from its
 * top, in the upper third of the area.
 */
export function revealOffset(opts: {
  fieldTop: number;
  fieldBottom: number;
  viewTop: number;
  viewBottom: number;
  offset: number;
  margin?: number;
}): number | null {
  const margin = opts.margin ?? REVEAL_MARGIN;
  const visible = opts.viewBottom - opts.viewTop;
  const height = opts.fieldBottom - opts.fieldTop;
  if (visible <= 0) return null;
  if (height + margin * 2 > visible) {
    // Too tall to fit: its top belongs in the upper third of what's visible.
    if (opts.fieldTop >= opts.viewTop && opts.fieldTop <= opts.viewTop + visible / 3) return null;
    return Math.max(0, opts.offset + (opts.fieldTop - opts.viewTop) - margin);
  }
  if (opts.fieldBottom + margin > opts.viewBottom) {
    return Math.max(0, opts.offset + (opts.fieldBottom + margin - opts.viewBottom));
  }
  if (opts.fieldTop - margin < opts.viewTop) {
    return Math.max(0, opts.offset - (opts.viewTop - (opts.fieldTop - margin)));
  }
  return null;
}
