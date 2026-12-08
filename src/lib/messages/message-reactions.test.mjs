// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MESSAGE_REACTIONS,
  applyReactionToggle,
  isMessageReactionKey,
  messageReactionKey,
  summariseMessageReactions,
  toggleStoredReaction,
} from "./message-reactions.ts";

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
