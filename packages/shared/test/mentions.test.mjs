// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_MENTIONS,
  applyMention,
  extractMentions,
  isMentionQuery,
  mentionQueryAt,
  mentionText,
  newMentions,
  splitMentions,
} from "../src/mentions.ts";

test("split: text and mentions in order", () => {
  assert.deepEqual(splitMentions("This. @nightshiftnora said it better."), [
    { type: "text", text: "This. " },
    { type: "mention", text: "@nightshiftnora", username: "nightshiftnora" },
    { type: "text", text: " said it better." },
  ]);
  assert.deepEqual(
    splitMentions("@sal @kettle_2").filter((s) => s.type === "mention").map((s) => s.username),
    ["sal", "kettle_2"],
  );
  assert.deepEqual(splitMentions(""), []);
});

test("split: emails, short and long handles aren't mentions", () => {
  assert.equal(splitMentions("write to me@example.com").some((s) => s.type === "mention"), false);
  assert.equal(splitMentions("hi @ab").some((s) => s.type === "mention"), false);
  assert.equal(splitMentions(`@${"a".repeat(31)}`).some((s) => s.type === "mention"), false);
  assert.equal(splitMentions("(@sal)").filter((s) => s.type === "mention").length, 1);
  assert.equal(splitMentions("@@sal").some((s) => s.type === "mention"), false);
});

test("extract: from post HTML, lowercase, once each, capped", () => {
  assert.deepEqual(extractMentions("<p>Hi @Sal and <strong>@kettle</strong></p><p>@sal again</p>"), ["sal", "kettle"]);
  assert.deepEqual(extractMentions("<p>a&amp;@sal</p>"), []);
  const many = Array.from({ length: 30 }, (_, i) => `@user${String(i).padStart(2, "0")}`).join(" ");
  assert.equal(extractMentions(many).length, MAX_MENTIONS);
  assert.match(mentionText("<p>one</p><p>two</p>"), /one\n\s*two/);
});

test("new mentions: only those added by an edit", () => {
  assert.deepEqual(newMentions("<p>@sal</p>", "<p>@sal and @nora</p>"), ["nora"]);
  assert.deepEqual(newMentions(null, "@sal"), ["sal"]);
});

test("query: the @-word before the cursor", () => {
  assert.deepEqual(mentionQueryAt("hey @sa", 7), { start: 4, end: 7, query: "sa" });
  assert.deepEqual(mentionQueryAt("@", 1), { start: 0, end: 1, query: "" });
  assert.deepEqual(mentionQueryAt("hey @salt and", 7), { start: 4, end: 9, query: "sa" });
  assert.equal(mentionQueryAt("me@example", 10), null);
  assert.equal(mentionQueryAt("hey @sal ", 9), null);
  assert.equal(isMentionQuery("sal_1"), true);
  assert.equal(isMentionQuery("sal!"), false);
});

test("apply: puts @handle and a space in place", () => {
  const q = mentionQueryAt("hey @sa", 7);
  assert.deepEqual(applyMention("hey @sa", q, "saltandsignal"), { text: "hey @saltandsignal ", cursor: 19 });
  const q2 = mentionQueryAt("hey @sa there", 7);
  assert.deepEqual(applyMention("hey @sa there", q2, "sal"), { text: "hey @sal there", cursor: 9 });
});
