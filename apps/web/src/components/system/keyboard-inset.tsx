"use client";

import { useEffect } from "react";

/**
 * Keeps fields clear of the on-screen keyboard on the mobile web (F.21),
 * using the visual viewport (both iOS Safari and Chrome on Android leave the
 * layout viewport alone and shrink the visual one when the keyboard opens).
 *
 * On <html> it sets:
 * - `data-keyboard="open"` while the keyboard is up (globals.css hides the
 *   bottom nav then, and docks `[data-keyboard-dock]` boxes on top of it);
 * - `--kb-inset`: how much of the layout viewport the keyboard covers;
 * - `--vv-top` and `--vvh`: the visible area, for `[data-keyboard-fit]`
 *   (a chat fills exactly what you can see).
 *
 * And when a field gets focus, or the keyboard changes size, the focused
 * field is scrolled into the visible area if it isn't already.
 */
export default function KeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    // The tallest the visible area has been at this width (keyboard closed).
    let tallest = { width: 0, height: 0 };
    let frame = 0;

    const isField = (el: Element | null): el is HTMLElement =>
      !!el &&
      el instanceof HTMLElement &&
      (el.isContentEditable ||
        el.tagName === "TEXTAREA" ||
        (el.tagName === "INPUT" &&
          !["button", "checkbox", "radio", "submit", "reset", "range", "color", "file"].includes(
            (el as HTMLInputElement).type,
          )));

    const revealFocused = () => {
      const el = document.activeElement;
      if (!isField(el) || el.closest("[data-keyboard-fit]")) return;
      const rect = el.getBoundingClientRect();
      const visibleTop = vv.offsetTop;
      const visibleBottom = vv.offsetTop + vv.height;
      // A little room above the keyboard for the field's own buttons.
      const margin = 16;
      if (rect.bottom + margin > visibleBottom || rect.top < visibleTop) {
        el.scrollIntoView({ block: rect.height > vv.height * 0.6 ? "start" : "center", behavior: "auto" });
      }
    };

    const update = () => {
      frame = 0;
      if (window.innerWidth !== tallest.width) tallest = { width: window.innerWidth, height: vv.height };
      tallest.height = Math.max(tallest.height, vv.height);
      const open = tallest.height - vv.height > 120 && isField(document.activeElement);
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty("--kb-inset", `${open ? inset : 0}px`);
      root.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
      root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
      if (open) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;
      if (open) revealFocused();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // Focus moves before the keyboard finishes opening: check again shortly.
    const onFocus = () => {
      schedule();
      window.setTimeout(schedule, 320);
    };

    update();
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocus);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocus);
      delete root.dataset.keyboard;
    };
  }, []);
  return null;
}
