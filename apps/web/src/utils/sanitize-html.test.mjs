// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { POST_HTML_ALLOWED_CLASSES, sanitizePostHtml } from "./sanitize-html.ts";
import { POST_EDITOR_THEME } from "../lib/editor-theme.ts";

// Real output of the editor ($generateHtmlFromNodes with POST_EDITOR_THEME).
const EDITOR_HTML =
  '<p><span style="white-space: pre-wrap;">plain  </span><b><strong class="font-bold" style="white-space: pre-wrap;">bold</strong></b>' +
  '<i><em class="font-italic" style="white-space: pre-wrap;">ital</em></i>' +
  '<code spellcheck="false" style="white-space: pre-wrap;"><span class="font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">code</span></code></p>';

test("editor output keeps its tags and theme classes, loses style", () => {
  assert.equal(
    sanitizePostHtml(EDITOR_HTML),
    '<p><span>plain  </span><b><strong class="font-bold">bold</strong></b>' +
      '<i><em class="font-italic">ital</em></i>' +
      '<code><span class="font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">code</span></code></p>',
  );
});

test("style and every other attribute the editor doesn't produce are stripped", () => {
  const out = sanitizePostHtml(
    '<p style="position:fixed;inset:0" id="x" onclick="alert(1)" data-x="1" dir="rtl" title="t">hi</p>' +
      '<a href="javascript:alert(1)" target="_blank" rel="x">link</a>',
  );
  assert.equal(out, "<p>hi</p><a>link</a>");
});

test("class names outside the editor theme are dropped", () => {
  assert.equal(
    sanitizePostHtml('<span class="fixed inset-0 z-50 font-bold">x</span>'),
    '<span class="font-bold">x</span>',
  );
  assert.equal(sanitizePostHtml('<span class="fixed inset-0">x</span>'), "<span>x</span>");
});

test("spoiler markup from the renderer survives", () => {
  assert.equal(
    sanitizePostHtml('<span class="spoiler" data-spoiler="1">secret</span>'),
    '<span class="spoiler" data-spoiler="1">secret</span>',
  );
});

test("scripts and disallowed tags go; text stays", () => {
  assert.equal(sanitizePostHtml("<script>alert(1)</script><p>ok</p>"), "<p>ok</p>");
  assert.equal(sanitizePostHtml('<img src=x onerror="alert(1)"><div>text</div>'), "text");
});

test("sanitising twice changes nothing (save, then render)", () => {
  const once = sanitizePostHtml(EDITOR_HTML);
  assert.equal(sanitizePostHtml(once), once);
});

test("every editor theme class is allowed", () => {
  for (const value of Object.values(POST_EDITOR_THEME.text)) {
    for (const name of value.split(/\s+/)) {
      assert.ok(POST_HTML_ALLOWED_CLASSES.has(name), name);
    }
  }
});

test("strikethrough from the editor (and the app) survives (F.27)", () => {
  assert.equal(
    sanitizePostHtml('<p><s><span class="line-through" style="white-space: pre-wrap;">gone</span></s> <s>also</s></p>'),
    '<p><s><span class="line-through">gone</span></s> <s>also</s></p>',
  );
});
