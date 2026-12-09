/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { addMessage, chatRows, dayLabel, formatDuration, mergeOlder, uploadName } from "./chat.ts";
import { applyReactionToggle, setStoredReaction, summariseMessageReactions, toggleStoredReaction } from "@ostracon/shared/message-reactions";
import { chatRowPreview, conversationName, isConversationUnread, requestKindLine } from "@ostracon/shared/inbox";

const now = new Date(2026, 11, 8, 12, 0);
const at = (h: number, m: number, day = 8) => new Date(2026, 11, day, h, m).toISOString();

test("day labels", () => {
  assert.equal(dayLabel(at(9, 0), now), "Today");
  assert.equal(dayLabel(at(9, 0, 7), now), "Yesterday");
  assert.equal(dayLabel(at(9, 0, 3), now), "Thursday");
  assert.equal(dayLabel(at(9, 0, 1), now), "1 Dec");
  assert.equal(dayLabel(new Date(2025, 0, 2).toISOString(), now), "2 Jan 2025");
});

test("chat rows: day dividers and runs per sender within 5 minutes", () => {
  const msgs = [
    { id: "a", sender_id: "them", created_at: at(9, 0, 7) },
    { id: "b", sender_id: "me", created_at: at(9, 0) },
    { id: "c", sender_id: "me", created_at: at(9, 3) },
    { id: "d", sender_id: "me", created_at: at(9, 20) },
    { id: "e", sender_id: "them", created_at: at(9, 21) },
  ];
  const rows = chatRows(msgs, "me", now);
  assert.deepEqual(
    rows.map((r) => (r.kind === "day" ? r.label : `${r.id}:${r.mine ? "me" : "them"}:${r.firstOfRun ? "F" : "-"}${r.lastOfRun ? "L" : "-"}`)),
    ["Yesterday", "a:them:FL", "Today", "b:me:F-", "c:me:-L", "d:me:FL", "e:them:FL"],
  );
});

test("older pages and realtime inserts don't duplicate", () => {
  const cur = [{ id: "b", sender_id: "x", created_at: at(9, 1) }];
  const older = [
    { id: "a", sender_id: "x", created_at: at(9, 0) },
    { id: "b", sender_id: "x", created_at: at(9, 1) },
  ];
  assert.deepEqual(mergeOlder(older, cur).map((m) => m.id), ["a", "b"]);
  assert.equal(addMessage(cur, cur[0]).length, 1);
  assert.equal(addMessage(cur, { id: "c", sender_id: "x", created_at: at(9, 2) }).length, 2);
});

test("durations and upload names", () => {
  assert.equal(formatDuration(7_400), "0:07");
  assert.equal(formatDuration(92_000), "1:32");
  assert.deepEqual(uploadName("voice", null), { name: "voice.m4a", type: "audio/mp4" });
  assert.deepEqual(uploadName("image", "image/png"), { name: "photo.png", type: "image/png" });
  assert.deepEqual(uploadName("image", "application/x-evil"), { name: "photo.jpg", type: "image/jpeg" });
});

test("message reactions: icon keys, one per person, toggles off old emoji too", () => {
  const rows = [
    { message_id: "m", user_id: "u1", emojis: ["hug", "❤️"] },
    { message_id: "m", user_id: "u2", emojis: ["heard"] },
  ];
  assert.deepEqual(summariseMessageReactions(rows, "u1").m, [
    { key: "heard", count: 1, mine: false },
    { key: "hug", count: 1, mine: true },
  ]);
  assert.deepEqual(toggleStoredReaction(["❤️"], "hug"), []);
  assert.deepEqual(toggleStoredReaction([], "same"), ["same"]);
  assert.deepEqual(applyReactionToggle([{ key: "hug", count: 1, mine: true }], "hug"), []);
});

test("inbox wording", () => {
  assert.equal(chatRowPreview({ content: "hi", created_at: at(9, 0), sender_id: "me", message_type: "text", is_deleted: false }, "me"), "You: hi");
  assert.equal(conversationName(null, false, [{ id: "1", username: "sal", avatar_url: null }]), "@sal");
  assert.equal(isConversationUnread({ content: "", created_at: at(9, 0), sender_id: "them", message_type: "text", is_deleted: false }, "me", at(8, 0)), true);
  assert.equal(requestKindLine(null), "Message request");
});

test("removed message reactions (removed_at set) don't count", () => {
  const rows = [
    { message_id: "m1", user_id: "a", emojis: ["hug"], removed_at: null },
    { message_id: "m1", user_id: "b", emojis: [], removed_at: "2026-12-09T00:00:00Z" },
    { message_id: "m1", user_id: "c", emojis: ["hug"], removed_at: "2026-12-09T00:00:00Z" },
    { message_id: "m2", user_id: "a", emojis: ["same"], removed_at: "2026-12-09T00:00:00Z" },
  ];
  assert.deepEqual(summariseMessageReactions(rows, "a"), { m1: [{ key: "hug", count: 1, mine: true }] });
  assert.deepEqual(setStoredReaction(["hug", "same"], "hug", false), ["same"], "only that reaction goes");
  assert.deepEqual(setStoredReaction([], "same", true), ["same"]);
});
