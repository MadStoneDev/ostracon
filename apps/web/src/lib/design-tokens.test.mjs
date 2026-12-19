// Run with: npm test
// Checks the design tokens in src/app/globals.css (the one source of truth):
// every token exists in both themes and every text pairing the components
// use holds WCAG AA (4.5:1). Non-text pairings (focus ring) need 3:1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { READER_PALETTES } from "@ostracon/shared/reader-style";
import { PROFILE_COLOURS, profileColour } from "@ostracon/shared/profile-colours";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

/** The --token: R G B declarations in the theme rule that sets color-scheme. */
function themeTokens(selectorRe, scheme) {
  const m = css.match(
    new RegExp(`${selectorRe.source}\\s*\\{(\\s*color-scheme:\\s*${scheme};[^}]*)\\}`),
  );
  assert.ok(m, `no rule for ${selectorRe}`);
  const tokens = {};
  for (const [, name, r, g, b] of m[1].matchAll(/--([a-z-]+):\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) {
    tokens[name] = [Number(r), Number(g), Number(b)];
  }
  return tokens;
}

const day = themeTokens(/:root,\s*\.light/, "light");
const night = themeTokens(/\.dark/, "dark");

const TOKENS = [
  "paper", "sheet", "sand", "rule", "rule-strong", "ink", "pencil",
  "coral", "coral-tint", "coral-ink", "on-coral", "amber-ink", "amber-tint", "moss-ink",
];

function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// [text, background]: every text pairing the ui components use.
const TEXT_PAIRS = [
  ...["paper", "sheet", "sand", "coral-tint"].flatMap((bg) => [
    ["ink", bg],
    ["pencil", bg],
  ]),
  ["coral-ink", "paper"],
  ["coral-ink", "sheet"],
  ["on-coral", "coral"],
  ["paper", "ink"], // primary button
  // Admin queue timers: amber "due soon", coral-ink "urgent".
  ...["paper", "sheet", "sand", "amber-tint"].map((bg) => ["amber-ink", bg]),
  ["ink", "amber-tint"],
  // "Available" (Setup).
  ...["paper", "sheet", "sand"].map((bg) => ["moss-ink", bg]),
];

test("the day tokens match DESIGN.md", () => {
  const expected = {
    paper: "#F6F3EE", sheet: "#FDFCFA", sand: "#EFE9E1", rule: "#E4DED6",
    "rule-strong": "#968B80", ink: "#1F1D1B", pencil: "#5E5852",
    coral: "#F29A8D", "coral-tint": "#FCE3DE", "coral-ink": "#B4473A",
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.deepEqual(day[name], hex(value), name);
  }
});

test("the night tokens match DESIGN.md where it gives them", () => {
  const expected = {
    paper: "#171513", sheet: "#211E1B", rule: "#34302C",
    ink: "#EDE7DF", pencil: "#A79E94", coral: "#F4A497",
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.deepEqual(night[name], hex(value), name);
  }
});

for (const [themeName, theme] of [["day", day], ["night", night]]) {
  test(`${themeName}: every token is defined`, () => {
    for (const name of TOKENS) assert.ok(theme[name], `${themeName} is missing --${name}`);
  });

  test(`${themeName}: text contrast is at least 4.5:1`, () => {
    for (const [fg, bg] of TEXT_PAIRS) {
      const ratio = contrast(theme[fg], theme[bg]);
      assert.ok(ratio >= 4.5, `${themeName} ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${themeName}: control edges (rule-strong) hold 3:1`, () => {
    for (const bg of ["paper", "sheet"]) {
      const ratio = contrast(theme["rule-strong"], theme[bg]);
      assert.ok(ratio >= 3, `${themeName} rule-strong on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${themeName}: the focus ring holds 3:1`, () => {
    for (const bg of ["paper", "sheet"]) {
      const ratio = contrast(theme["coral-ink"], theme[bg]);
      assert.ok(ratio >= 3, `${themeName} focus ring on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test("profile colour schemes resolve, unknown values fall back to coral", () => {
  assert.equal(profileColour(null).id, "coral");
  assert.equal(profileColour("nope").id, "coral");
  assert.equal(profileColour("dusk").main, "#8E86B5");
  assert.equal(Object.keys(PROFILE_COLOURS).length, 5);
});

test("profile colours: the text colour of each can be read by day and by night", () => {
  for (const scheme of Object.values(PROFILE_COLOURS)) {
    for (const [name, theme] of [["day", day], ["night", night]]) {
      for (const bg of ["paper", "sheet"]) {
        const ratio = contrast(hex(scheme.text[name]), theme[bg]);
        assert.ok(ratio >= 4.5, `${scheme.id} text on ${name} ${bg} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});

test("reader themes: globals.css has the shared colours, and all of it can be read", () => {
  const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  for (const [id, modes] of Object.entries(READER_PALETTES)) {
    for (const [mode, base] of [["day", day], ["night", night]]) {
      const prefix = mode === "night" ? "\\n  \\.dark " : "\\n  ";
      const rule = css.match(new RegExp(`${prefix}\\[data-reader-theme="${id}"\\] \\{([^}]*)\\}`));
      assert.ok(rule, `no ${mode} rule for ${id}`);
      const theme = { ...base };
      for (const [, name, r, g, b] of rule[1].matchAll(/--([a-z-]+):\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) {
        theme[name] = [Number(r), Number(g), Number(b)];
      }
      for (const [key, value] of Object.entries(modes[mode])) {
        assert.deepEqual(theme[kebab(key)], hex(value), `${id} ${mode} ${key}`);
      }
      for (const [fg, bg] of TEXT_PAIRS.filter(([fg, bg]) => !/amber|moss/.test(fg + bg))) {
        const ratio = contrast(theme[fg], theme[bg]);
        assert.ok(ratio >= 4.5, `${id} ${mode}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
      }
      for (const bg of ["paper", "sheet"]) {
        const ratio = contrast(theme["rule-strong"], theme[bg]);
        assert.ok(ratio >= 3, `${id} ${mode}: rule-strong on ${bg} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});
