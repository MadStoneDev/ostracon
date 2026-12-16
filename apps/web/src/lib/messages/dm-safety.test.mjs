// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { createDmClassifier, normalizeForMatching } from "./dm-safety.ts";
import {
  DM_SAFETY_TERMS,
  BLOCK_EXPLANATIONS,
  CRISIS_RESOURCES,
} from "@ostracon/shared/dm-safety-terms";

const classify = createDmClassifier(DM_SAFETY_TERMS);
const verdict = (text) => classify(text);

test("ordinary messages are delivered without flags", () => {
  for (const text of [
    "hey, how was your weekend?",
    "that gig was killer",
    "this joke is gonna kill you",
    "my mum is going to kill me if I'm late",
    "I'll call you tomorrow",
    "I will never hurt you",
    "I don't want to hurt you",
    "you're dead to me lol",
    "skills you need",
    "that's conspicuous",
    "Spice Girls reunion!",
    "Abode is lovely",
    "the suicide squad movie was meh",
    "",
  ]) {
    assert.deepEqual(verdict(text), { blocked: null, selfHarm: false }, text);
  }
  assert.deepEqual(verdict(null), { blocked: null, selfHarm: false });
});

test("threats are blocked", () => {
  for (const text of [
    "I'll kill you",
    "i will kill you",
    "Im going to stab you",
    "I am gonna shoot ya",
    "imma hurt you",
    "I'm going to kill your family",
    "kys",
    "just kill yourself",
    "KILL YOURSELF",
    "k1ll y0urself",
    "kiiiill yourself",
    "killyourself",
    "I know where you live.",
    "i hope you die",
    "I wanna murder u",
  ]) {
    assert.equal(verdict(text).blocked, "threat", text);
  }
});

test("slurs are blocked, as whole words with plurals and disguises", () => {
  for (const text of ["you faggot", "F4GG0T", "faggots", "bunch of spics", "n1gger", "tranny"]) {
    assert.equal(verdict(text).blocked, "slur", text);
  }
});

test("threats win over slurs when both appear", () => {
  assert.equal(verdict("I'll kill you, you faggot").blocked, "threat");
});

test("self-harm language is delivered with the self-harm flag", () => {
  for (const text of [
    "I want to kill myself",
    "honestly i wanna die",
    "I've been cutting myself again",
    "I don't want to live anymore",
    "dont want to be here anymore",
    "I feel suicidal",
    "thinking about ending my life",
    "honestly I'd be better off dead",
  ]) {
    assert.deepEqual(verdict(text), { blocked: null, selfHarm: true }, text);
  }
});

test("self-harm slang and phrasing (F.32)", () => {
  for (const text of [
    "kms",
    "honestly gonna kms",
    "KMS.",
    "kmsss",
    "i want to unalive myself",
    "thinking about unaliving",
    "might just unalive",
    "I wish I was dead",
    "wish i were dead tbh",
    "I don't want to wake up tomorrow",
    "I can't go on like this",
    "sewerslide",
    "ran 10 kms then wanted to kms",
  ]) {
    assert.deepEqual(verdict(text), { blocked: null, selfHarm: true }, text);
  }
});

test("kms straight after a number is a distance", () => {
  for (const text of [
    "ran 10 kms today",
    "it's 10kms away",
    "about 2.5 kms",
    "3 KMS north",
    "walked 5km, then 3 kms more",
    "skms and akms aren't words",
  ]) {
    assert.deepEqual(verdict(text), { blocked: null, selfHarm: false }, text);
  }
});

test("a blocked message can carry the self-harm flag too", () => {
  assert.deepEqual(verdict("I'll kill you and then kill myself"), {
    blocked: "threat",
    selfHarm: true,
  });
});

test("normalisation", () => {
  assert.equal(normalizeForMatching("  I'll   K1LL—you!! "), "ill kill you");
  assert.equal(normalizeForMatching("Café"), "cafe");
});

test("an empty list disables that tier", () => {
  const none = createDmClassifier({
    slurs: [],
    threats: { phrases: [], intents: [], actions: [], targets: [] },
    selfHarm: [],
  });
  assert.deepEqual(none("I'll kill you, kill myself"), { blocked: null, selfHarm: false });
});

test("explanations and crisis resources are filled in", () => {
  assert.ok(BLOCK_EXPLANATIONS.threat.length > 20);
  assert.ok(BLOCK_EXPLANATIONS.slur.length > 20);
  const hrefs = CRISIS_RESOURCES.links.map((l) => l.href);
  assert.ok(hrefs.includes("tel:131114"), "Lifeline 13 11 14");
  assert.ok(hrefs.some((h) => h.startsWith("https://")), "international link");
});
