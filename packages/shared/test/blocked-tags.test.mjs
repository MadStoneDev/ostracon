// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BLOCKED_TAG_EXACT,
  checkCustomTag,
  isBlockedTag,
  normaliseTagTerm,
} from "../src/blocked-tags.ts";

test("the removed curated kink tags are all blocked", () => {
  for (const t of ["BDSM", "Dom/sub", "Rough sex", "Praise kink", "Degradation", "Dead Dove", "Non-con", "Dub-con"]) {
    assert.equal(isBlockedTag(t), true, t);
  }
});

test("close variants are blocked: case, spacing, punctuation, letter swaps, plurals", () => {
  for (const t of [
    "noncon", "NON CON", "non_con", "n0n-c0n", "nonconsensual", "non-consensual sex",
    "dubcon", "dub con", "dubious-consent", "dead dove do not eat", "deaddove",
    "bdsm life", "#bdsm", "b.d.s.m", "rough-sex", "r0ugh s3x", "praisekink",
    "CNC", "rape play", "kinky", "Kinks", "bdsms",
  ]) {
    assert.equal(isBlockedTag(t), true, t);
  }
});

test("ordinary tags are allowed", () => {
  for (const t of [
    "Nonconformist", "nonconformity", "Poetry", "Mental Health", "Slow burn",
    "Hurt/Comfort", "Dominoes", "Dove", "Roughing it", "Self-care", "Grief",
    "Land degradation", "Consent education",
  ]) {
    assert.equal(isBlockedTag(t), false, t);
  }
});

test("normalising strips case, accents, punctuation and swaps", () => {
  assert.equal(normaliseTagTerm("Nön-C0n"), "noncon");
  assert.equal(normaliseTagTerm("Hi!"), "hii");
  assert.equal(normaliseTagTerm("B.D.S.M"), "bdsm");
});

test("checkCustomTag: cleans and explains refusals", () => {
  assert.deepEqual(checkCustomTag("  #Late   night  thoughts "), { ok: true, tag: "Late night thoughts" });
  const refused = checkCustomTag("Non-con");
  assert.equal(refused.ok, false);
  assert.match(refused.error, /can't be used as a tag/);
  assert.match(refused.error, /NSFW/);
  assert.equal(checkCustomTag("a").ok, false);
  assert.equal(checkCustomTag("x".repeat(31)).ok, false);
  assert.equal(checkCustomTag("<script>").ok, false);
  assert.equal(checkCustomTag(42).ok, false);
});

test("the exact list has no duplicates once normalised (keeps the file tidy)", () => {
  const seen = new Map();
  for (const t of BLOCKED_TAG_EXACT) {
    const n = normaliseTagTerm(t);
    if (seen.has(n)) assert.fail(`"${t}" duplicates "${seen.get(n)}"`);
    seen.set(n, t);
  }
});
