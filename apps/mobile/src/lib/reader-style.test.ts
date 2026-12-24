/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { READER_FONTS, READER_THEMES } from "@ostracon/shared/reader-style";
import { DAY, NIGHT, contrast } from "../theme/tokens.ts";
import { READING_FONTS, readerPalette } from "./reader-style.ts";

test("every reader theme can be read, by day and by night", () => {
  for (const theme of READER_THEMES) {
    for (const scheme of ["day", "night"] as const) {
      const p = readerPalette(theme, scheme);
      const where = `${theme} ${scheme}`;
      for (const bg of [p.paper, p.sheet]) {
        assert.ok(contrast(p.ink, bg) >= 7, `${where}: ink`);
        for (const text of [p.pencil, p.coralInk, p.danger]) assert.ok(contrast(text, bg) >= 4.5, `${where}: ${text} on ${bg}`);
      }
      assert.ok(contrast(p.onCoral, p.coral) >= 4.5, `${where}: coral button`);
    }
  }
});

test("Paper is the app's own look, and every font has its four files", () => {
  assert.deepEqual(readerPalette("paper", "day"), DAY);
  assert.deepEqual(readerPalette("paper", "night"), NIGHT);
  for (const font of READER_FONTS) assert.equal(new Set(Object.values(READING_FONTS[font])).size, 4, font);
});
