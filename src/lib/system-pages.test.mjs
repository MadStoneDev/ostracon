// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { YOUNG_PEOPLE_HELP_LINES, formatEnd, restrictionReason, safeNext } from "./system-pages.ts";
import { KEYPAD, PIN_LENGTH, pressKey, wrongPinMessage } from "./pin-pad.ts";
import { MARKETING_PATHS, hidesTopBar, robotsAllowList } from "./marketing.ts";
import { PLUS_PRICES, PLUS_PRICE_LABEL } from "./plus.ts";

test("under 21: Kids Helpline is first, with Lifeline and 000", () => {
  assert.equal(YOUNG_PEOPLE_HELP_LINES[0].name, "Kids Helpline");
  assert.equal(YOUNG_PEOPLE_HELP_LINES[0].phone, "1800 55 1800");
  assert.equal(YOUNG_PEOPLE_HELP_LINES[0].tel, "1800551800");
  const phones = YOUNG_PEOPLE_HELP_LINES.map((l) => l.phone);
  assert.ok(phones.includes("13 11 14"));
  assert.ok(phones.includes("000"));
});

test("suspension end in Brisbane time", () => {
  const text = formatEnd("2026-12-12T05:00:00Z");
  assert.match(text, /Saturday/);
  assert.match(text, /12 December/);
  assert.match(text, /3:00\s?pm/i);
  assert.equal(formatEnd(null), null);
  assert.equal(formatEnd("nope"), null);
});

test("restriction reasons and safe redirects", () => {
  assert.equal(restrictionReason("suspended"), "suspended");
  assert.equal(restrictionReason(["banned"]), "banned");
  assert.equal(restrictionReason("other"), null);
  assert.equal(safeNext("/messages?x=1"), "/messages?x=1");
  assert.equal(safeNext("//evil.example"), "/explore");
  assert.equal(safeNext("/\\evil.example"), "/explore");
  assert.equal(safeNext("https://evil.example"), "/explore");
  assert.equal(safeNext(undefined), "/explore");
});

test("PIN keypad", () => {
  assert.equal(PIN_LENGTH, 4);
  assert.deepEqual(KEYPAD.flat().filter((k) => /\d/.test(k)).sort(), ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  let pin = "";
  for (const k of ["1", "2", "x", "3", "4", "5"]) pin = pressKey(pin, k);
  assert.equal(pin, "1234", "stops at four digits and ignores other keys");
  assert.equal(pressKey(pin, "back"), "123");
  assert.equal(pressKey(pin, "Backspace"), "123");
  assert.equal(pressKey(pin, "Escape"), "");
  assert.equal(wrongPinMessage(3), "Wrong PIN. 3 tries left.");
  assert.equal(wrongPinMessage(1), "Wrong PIN. 1 try left.");
  assert.match(wrongPinMessage(0), /Too many tries/);
});

test("only marketing pages are indexed", () => {
  assert.deepEqual([...MARKETING_PATHS], ["/", "/info", "/support", "/terms-of-service", "/privacy-policy"]);
  assert.deepEqual(robotsAllowList(), ["/$", "/info", "/support", "/terms-of-service", "/privacy-policy"]);
  for (const p of ["/profile", "/post", "/story", "/connect", "/messages", "/explore"]) {
    assert.ok(!MARKETING_PATHS.some((m) => m !== "/" && p.startsWith(m)), `${p} is not marketing`);
  }
});

test("pages with their own header hide the TopBar", () => {
  for (const p of ["/", "/auth", "/auth/mfa-verify", "/profile/setup", "/locked", "/unavailable", "/age-restricted", "/error"]) {
    assert.equal(hidesTopBar(p), true, p);
  }
  for (const p of ["/explore", "/profile", "/profile/nora", "/authors", "/settings"]) {
    assert.equal(hidesTopBar(p), false, p);
  }
});

test("Ostracon+ prices", () => {
  assert.equal(PLUS_PRICES.monthly, "A$2.49");
  assert.equal(PLUS_PRICES.yearly, "A$24.99");
  assert.equal(PLUS_PRICE_LABEL, "A$2.49/month");
});
