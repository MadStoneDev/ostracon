/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeMention, mentionPath, pickMention } from "./mentions.ts";

test("active mention: the @-word at a collapsed cursor", () => {
  assert.deepEqual(activeMention("hi @sa", { start: 6, end: 6 }), { start: 3, end: 6, query: "sa" });
  assert.equal(activeMention("hi @sa", { start: 3, end: 6 }), null);
  assert.equal(activeMention("hi sal", { start: 6, end: 6 }), null);
  assert.deepEqual(activeMention("@", null), { start: 0, end: 1, query: "" });
});

test("path and pick", () => {
  assert.equal(mentionPath("sa_1"), "/api/mentions?q=sa_1");
  const q = activeMention("hi @sa", { start: 6, end: 6 });
  assert.deepEqual(pickMention("hi @sa", q!, "sal"), { text: "hi @sal ", selection: { start: 8, end: 8 } });
});
