// apps/web/src/app/globals.css, prefers-reduced-motion (F.38): menus, toasts,
// sheets and the side drawer carry their -in and -out animation classes at
// the same time (data-[state=open]:animate-pop-in
// data-[state=closed]:animate-pop-out). A reduced-motion override that
// matched a class name alone matched both, the fade-out won, and anything
// open vanished a moment after it appeared. Every override must also check
// data-state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function reducedMotionBlock() {
  const start = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(start >= 0, "globals.css has a reduced-motion block");
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("unclosed reduced-motion block");
}

/** Each selector in the block that matches one of our animate-… classes by substring. */
function animationSelectors() {
  const block = reducedMotionBlock().replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [];
  for (const [, list] of block.matchAll(/([^{}]+)\{[^{}]*animation-name[^{}]*\}/g)) {
    for (const s of list.split(",")) {
      if (/class\*="animate-(pop|sheet|drawer)-(in|out)"/.test(s)) selectors.push(s.trim());
    }
  }
  return selectors;
}

test("every -out override needs data-state closed, every -in override excludes it", () => {
  const selectors = animationSelectors();
  assert.ok(selectors.length >= 6, "the overrides are there");
  for (const s of selectors) {
    if (/-out"/.test(s)) assert.match(s, /\[data-state="closed"\]/, s);
    else assert.match(s, /:not\(\[data-state="closed"\]\)/, s);
  }
});

test("an open element with both classes matches only the fade-in", () => {
  // The same matching a browser does, for the classes menu.tsx and toast.tsx use.
  const el = {
    state: "open",
    className: "data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
  };
  const matches = (selector) => {
    const parts = [...selector.matchAll(/class\*="([^"]+)"/g)].map((m) => m[1]);
    if (!parts.every((p) => el.className.includes(p))) return false;
    if (/:not\(\[data-state="closed"\]\)/.test(selector)) return el.state !== "closed";
    if (/\[data-state="closed"\]/.test(selector)) return el.state === "closed";
    return true;
  };
  const hits = animationSelectors().filter(matches);
  assert.ok(hits.length > 0 && hits.every((s) => /-in"/.test(s)), `open: ${hits.join(" | ")}`);
  el.state = "closed";
  const closing = animationSelectors().filter(matches);
  assert.ok(closing.length > 0 && closing.every((s) => /-out"/.test(s)), `closed: ${closing.join(" | ")}`);
});
