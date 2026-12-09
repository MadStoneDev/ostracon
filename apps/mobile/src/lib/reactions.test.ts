/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REACTION_SETS,
  applyViewerReaction,
  emptyReactionSummary,
  normaliseReactionSummary,
  reactionAfterTap,
  reactionNotificationText,
  reactionSetFor,
  totalReactions,
} from "@ostracon/shared/reactions";

test("three sets of four, in DESIGN.md's order, no emoji", () => {
  assert.deepEqual(
    REACTION_SETS.vent.reactions.map((r) => [r.label, r.icon]),
    [["Heard", "ear"], ["Hug", "heart"], ["Same", "users"], ["Strength", "shield"]],
  );
  assert.deepEqual(
    REACTION_SETS.story.reactions.map((r) => r.label),
    ["Loved it", "Gripping", "Beautiful", "More please"],
  );
  assert.deepEqual(
    REACTION_SETS.after_dark.reactions.map((r) => r.key),
    ["after_dark.hot", "after_dark.into_it", "after_dark.wow", "after_dark.encore"],
  );
  for (const set of Object.values(REACTION_SETS)) {
    for (const r of set.reactions) assert.doesNotMatch(r.label, /\p{Extended_Pictographic}/u);
  }
});

test("NSFW wins, then threads and chapters, else vent", () => {
  assert.equal(reactionSetFor({ postType: "vent" }), "vent");
  assert.equal(reactionSetFor({ postType: "thread" }), "story");
  assert.equal(reactionSetFor({ postType: "story" }), "story");
  assert.equal(reactionSetFor({ postType: "vent", isNsfw: true }), "after_dark");
  assert.equal(reactionSetFor({ postType: "story", isNsfw: true }), "after_dark");
  assert.equal(reactionSetFor({}), "vent");
});

test("tap picks, tapping another switches, tapping yours removes", () => {
  assert.equal(reactionAfterTap(null, "vent.hug"), "vent.hug");
  assert.equal(reactionAfterTap("vent.hug", "vent.same"), "vent.same");
  assert.equal(reactionAfterTap("vent.hug", "vent.hug"), null);
});

test("optimistic counts move one at a time, never below zero", () => {
  const s = { ...emptyReactionSummary("vent"), counts: { "vent.heard": 2, "vent.hug": 5, "vent.same": 0, "vent.strength": 1 } };
  const picked = applyViewerReaction(s, "vent.hug");
  assert.equal(picked.counts["vent.hug"], 6);
  assert.equal(picked.viewerReaction, "vent.hug");
  const switched = applyViewerReaction(picked, "vent.same");
  assert.equal(switched.counts["vent.hug"], 5);
  assert.equal(switched.counts["vent.same"], 1);
  const removed = applyViewerReaction(switched, null);
  assert.equal(removed.counts["vent.same"], 0);
  assert.equal(removed.viewerReaction, null);
  assert.equal(totalReactions(removed), 8);
  // A key from another set changes nothing.
  assert.equal(applyViewerReaction(s, "story.gripping"), s);
  const weird = { ...s, counts: { ...s.counts, "vent.heard": 0 }, viewerReaction: "vent.heard" };
  assert.equal(applyViewerReaction(weird, null).counts["vent.heard"], 0);
});

test("server summaries keep only the current set", () => {
  const s = normaliseReactionSummary(
    { reaction_set: "after_dark", counts: { "after_dark.hot": 3, "vent.hug": 9, "after_dark.wow": -1 }, viewer_reaction: "vent.hug" },
    "vent",
  );
  assert.equal(s.set, "after_dark");
  assert.equal(s.counts["after_dark.hot"], 3);
  assert.equal(s.counts["after_dark.wow"], 0);
  assert.equal("vent.hug" in s.counts, false);
  assert.equal(s.viewerReaction, null);
  assert.equal(normaliseReactionSummary(null, "story").set, "story");
});

test("notification text uses the reaction's label", () => {
  assert.equal(reactionNotificationText("sal", "vent.hug"), "sal reacted Hug to your post");
  assert.equal(reactionNotificationText("sal", null), "sal reacted to your post");
});
