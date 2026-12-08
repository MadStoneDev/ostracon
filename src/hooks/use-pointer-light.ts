"use client";

import { useCallback, useRef } from "react";

/**
 * The desktop pointer light on post cards (DESIGN.md "Motion" 3): a soft
 * coral glow that follows a fine pointer. Spread the returned handlers on an
 * element with the `pointer-light` class; the glow itself is CSS
 * (globals.css), which also hides it on touch and pins it in place under
 * prefers-reduced-motion. Updates are batched to one per frame.
 */
export function usePointerLight<T extends HTMLElement = HTMLElement>() {
  const frame = useRef<number | null>(null);

  const onPointerMove = useCallback((event: React.PointerEvent<T>) => {
    if (event.pointerType !== "mouse") return;
    const el = event.currentTarget;
    const { clientX, clientY } = event;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      el.style.setProperty("--light-x", `${((clientX - box.left) / box.width) * 100}%`);
      el.style.setProperty("--light-y", `${((clientY - box.top) / box.height) * 100}%`);
    });
  }, []);

  return { onPointerMove };
}
