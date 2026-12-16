/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REACTIONS,
  STARTER_REACTIONS,
  applyViewerReaction,
  emptyReactionSummary,
  isReactionAllowed,
  normaliseReactionSummary,
  reactionBarSlots,
  reactionAfterTap,
  reactionByKey,
  reactionCount,
  reactionNotificationText,
  totalReactions,
} from "@ostracon/shared/reactions";

// The shared rules as the app uses them (F.32): one set of 31 emoji, stored
// by key; the bar shows the top three, topped up with the starters (F.33).

test("one set of 31 emoji, stored by key", () => {
  assert.equal(REACTIONS.length, 31);
  assert.equal(reactionByKey("hug")?.emoji, "🫂");
  assert.deepEqual(STARTER_REACTIONS.map((k) => reactionByKey(k)?.emoji), ["🫂", "😔", "❤️"]);
});

test("tap picks, tapping another switches, tapping yours removes", () => {
  assert.equal(reactionAfterTap(null, "hug"), "hug");
  assert.equal(reactionAfterTap("hug", "joy"), "joy");
  assert.equal(reactionAfterTap("hug", "hug"), null);
});

test("optimistic counts move one at a time, never below zero", () => {
  const s = { total: 8, top: [{ key: "hug", count: 5 }, { key: "cry", count: 2 }, { key: "fire", count: 1 }], viewerReaction: null };
  const picked = applyViewerReaction(s, "hug");
  assert.equal(reactionCount(picked, "hug"), 6);
  assert.equal(picked.viewerReaction, "hug");
  const switched = applyViewerReaction(picked, "joy");
  assert.equal(reactionCount(switched, "hug"), 5);
  assert.equal(reactionCount(switched, "joy"), 1);
  const removed = applyViewerReaction(switched, null);
  assert.equal(reactionCount(removed, "joy"), 0);
  assert.equal(removed.viewerReaction, null);
  assert.equal(totalReactions(removed), 8);
  // An unknown key changes nothing.
  assert.equal(applyViewerReaction(s, "vent.hug"), s);
});

test("server summaries: total, top four, yours", () => {
  const s = normaliseReactionSummary({ total: 9, top: [{ key: "hug", count: 3 }, { key: "vent.hug", count: 9 }], viewer_reaction: "hug" });
  assert.deepEqual(s, { total: 9, top: [{ key: "hug", count: 3 }], viewerReaction: "hug" });
  assert.deepEqual(normaliseReactionSummary(null), emptyReactionSummary());
});

test("the bar: starters on a new post, the top three after, yours added for you", () => {
  const keys = (s: Parameters<typeof reactionBarSlots>[0]) => reactionBarSlots(s).map((x) => x.key);
  assert.deepEqual(keys(emptyReactionSummary()), ["hug", "pensive", "red_heart"]);
  assert.deepEqual(keys({ total: 2, top: [{ key: "fire", count: 2 }], viewerReaction: null }), ["fire", "hug", "pensive"]);
  const top = [{ key: "joy", count: 4 }, { key: "hug", count: 3 }, { key: "fire", count: 2 }, { key: "cry", count: 2 }];
  assert.deepEqual(keys({ total: 11, top, viewerReaction: "cry" }), ["joy", "hug", "fire", "cry"]);
});

test("sensitive posts: Support and Relate only", () => {
  assert.equal(isReactionAllowed("hug", { isSensitive: true }), true);
  assert.equal(isReactionAllowed("joy", { isSensitive: true }), false);
  assert.equal(isReactionAllowed("joy", { isSensitive: false }), true);
});

test("notification text shows the emoji", () => {
  assert.equal(reactionNotificationText("Priya", "hug"), "Priya reacted 🫂 to your post");
  assert.equal(reactionNotificationText("sal", null), "sal reacted to your post");
});
