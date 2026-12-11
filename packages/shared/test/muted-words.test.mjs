// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MUTE_DURATION_OPTIONS,
  cleanMutedWord,
  isMuteDuration,
  isMutedWordActive,
  mutedUntilLabel,
  mutedWordError,
  muteExpiry,
} from "../src/muted-words.ts";

const NOW = new Date("2026-12-10T10:00:00Z");

test("durations: the board's three, in order", () => {
  assert.deepEqual(MUTE_DURATION_OPTIONS.map((o) => o.label), ["Forever", "24 hours", "7 days"]);
  assert.equal(isMuteDuration("week"), true);
  assert.equal(isMuteDuration("month"), false);
  assert.equal(muteExpiry("forever", NOW), null);
  assert.equal(muteExpiry("day", NOW).toISOString(), "2026-12-11T10:00:00.000Z");
  assert.equal(muteExpiry("week", NOW).toISOString(), "2026-12-17T10:00:00.000Z");
});

test("words: cleaned and checked", () => {
  assert.equal(cleanMutedWord("  spoilers:   severance "), "spoilers: severance");
  assert.equal(mutedWordError("  "), "Type a word or phrase to mute.");
  assert.equal(mutedWordError("?!"), "Use at least one letter or number.");
  assert.equal(mutedWordError("x".repeat(101)), "Keep it to 100 characters.");
  assert.equal(mutedWordError("déjà vu"), null);
});

test("until: forever, hours, days", () => {
  assert.equal(mutedUntilLabel(null, NOW), "Forever");
  assert.equal(mutedUntilLabel("2026-12-11T10:00:00Z", NOW), "For 24 more hours");
  assert.equal(mutedUntilLabel("2026-12-10T10:30:00Z", NOW), "For 1 more hour");
  assert.match(mutedUntilLabel("2026-12-17T10:00:00Z", NOW), /^For 7 more days · until 17 Dec$/);
  assert.equal(mutedUntilLabel("2026-12-10T09:00:00Z", NOW), "Ending now");
  assert.equal(isMutedWordActive({ expiresAt: null }, NOW), true);
  assert.equal(isMutedWordActive({ expiresAt: "2026-12-10T09:00:00Z" }, NOW), false);
});
