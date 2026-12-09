// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MESSAGE_REACTIONS,
  applyReactionToggle,
  isMessageReactionKey,
  messageReactionKey,
  setStoredReaction,
  summariseMessageReactions,
  toggleStoredReaction,
} from "../src/message-reactions.ts";

test("four reactions, by key, with Tabler icon names (no emoji)", () => {
  assert.deepEqual(MESSAGE_REACTIONS.map((r) => r.key), ["heard", "hug", "same", "strength"]);
  for (const r of MESSAGE_REACTIONS) assert.match(r.icon, /^[a-z]+$/);
  assert.equal(isMessageReactionKey("hug"), true);
  assert.equal(isMessageReactionKey("❤️"), false);
  assert.equal(isMessageReactionKey("vent.hug"), false);
});

test("old emoji read as the nearest reaction; unknown ones are dropped", () => {
  assert.equal(messageReactionKey("❤️"), "hug");
  assert.equal(messageReactionKey("👍"), "heard");
  assert.equal(messageReactionKey("strength"), "strength");
  assert.equal(messageReactionKey("🦄"), null);
  assert.equal(messageReactionKey(null), null);
});

test("summary counts each person once per reaction, in display order", () => {
  const rows = [
    { message_id: "m1", user_id: "a", emojis: ["hug", "❤️"] },
    { message_id: "m1", user_id: "b", emojis: ["heard", "hug"] },
    { message_id: "m2", user_id: "b", emojis: ["🦄"] },
  ];
  const s = summariseMessageReactions(rows, "a");
  assert.deepEqual(s.m1, [
    { key: "heard", count: 1, mine: false },
    { key: "hug", count: 2, mine: true },
  ]);
  assert.equal(s.m2, undefined);
});

test("toggling off removes the key and old emoji for it; toggling on adds the key", () => {
  assert.deepEqual(toggleStoredReaction(["❤️", "heard"], "hug"), ["heard"]);
  assert.deepEqual(toggleStoredReaction(["heard"], "hug"), ["heard", "hug"]);
  assert.deepEqual(toggleStoredReaction(null, "same"), ["same"]);
});

test("optimistic toggle adds, removes and keeps order", () => {
  let list = applyReactionToggle([], "strength");
  assert.deepEqual(list, [{ key: "strength", count: 1, mine: true }]);
  list = applyReactionToggle([{ key: "strength", count: 1, mine: true }, { key: "hug", count: 2, mine: false }], "hug");
  assert.deepEqual(list.map((r) => r.key), ["hug", "strength"]);
  assert.deepEqual(list[0], { key: "hug", count: 3, mine: true });
  list = applyReactionToggle(list, "strength");
  assert.deepEqual(list, [{ key: "hug", count: 3, mine: true }]);
});

test("removed rows (migration 017) don't count", () => {
  const rows = [
    { message_id: "m1", user_id: "a", emojis: ["hug"], removed_at: null },
    { message_id: "m1", user_id: "b", emojis: [], removed_at: "2026-12-09T00:00:00Z" },
    // A removed row never counts, even if an old client left keys in it.
    { message_id: "m1", user_id: "c", emojis: ["hug"], removed_at: "2026-12-09T00:00:00Z" },
    { message_id: "m2", user_id: "b", emojis: ["same"], removed_at: "2026-12-09T00:00:00Z" },
  ];
  assert.deepEqual(summariseMessageReactions(rows, "b"), {
    m1: [{ key: "hug", count: 1, mine: false }],
  });
});

test("setting a reaction on or off is idempotent and drops old emoji for it", () => {
  assert.deepEqual(setStoredReaction([], "hug", true), ["hug"]);
  assert.deepEqual(setStoredReaction(["hug"], "hug", true), ["hug"]);
  assert.deepEqual(setStoredReaction(["❤️", "same"], "hug", true), ["same", "hug"]);
  assert.deepEqual(setStoredReaction(["❤️", "hug", "same"], "hug", false), ["same"]);
  assert.deepEqual(setStoredReaction(["same"], "hug", false), ["same"]);
  assert.deepEqual(setStoredReaction(null, "hug", false), []);
});
