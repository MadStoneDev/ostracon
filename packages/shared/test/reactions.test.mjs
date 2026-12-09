// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  REACTION_KEYS,
  REACTION_SETS,
  applyViewerReaction,
  emptyReactionSummary,
  normaliseReactionSummary,
  reactionAfterTap,
  reactionByKey,
  reactionNotificationText,
  reactionSetFor,
  totalReactions,
} from "../src/reactions.ts";

test("three fixed sets of four, keyed set.slug", () => {
  assert.deepEqual(Object.keys(REACTION_SETS), ["vent", "story", "after_dark"]);
  for (const s of Object.values(REACTION_SETS)) {
    assert.equal(s.reactions.length, 4);
    for (const r of s.reactions) assert.ok(r.key.startsWith(`${s.id}.`), r.key);
  }
  assert.deepEqual(
    REACTION_SETS.vent.reactions.map((r) => [r.label, r.icon]),
    [["Heard", "ear"], ["Hug", "heart"], ["Same", "users"], ["Strength", "shield"]],
  );
  assert.deepEqual(
    REACTION_SETS.story.reactions.map((r) => [r.label, r.icon]),
    [["Loved it", "heart"], ["Gripping", "bolt"], ["Beautiful", "star"], ["More please", "book"]],
  );
  assert.deepEqual(
    REACTION_SETS.after_dark.reactions.map((r) => [r.label, r.icon]),
    [["Hot", "flame"], ["Into it", "heart"], ["Wow", "eye"], ["Encore", "repeat"]],
  );
  assert.equal(REACTION_KEYS.length, 12);
  assert.equal(new Set(REACTION_KEYS).size, 12);
});

test("must match the keys migration 010 allows", () => {
  assert.deepEqual([...REACTION_KEYS], [
    "vent.heard", "vent.hug", "vent.same", "vent.strength",
    "story.loved_it", "story.gripping", "story.beautiful", "story.more_please",
    "after_dark.hot", "after_dark.into_it", "after_dark.wow", "after_dark.encore",
  ]);
});

test("no emoji in labels", () => {
  for (const key of REACTION_KEYS) {
    assert.match(reactionByKey(key).label, /^[A-Za-z ]+$/);
  }
});

test("the set follows the post: NSFW wins, then thread/story, else vent", () => {
  assert.equal(reactionSetFor({ postType: "vent", isNsfw: false }), "vent");
  assert.equal(reactionSetFor({ postType: "thread", isNsfw: false }), "story");
  assert.equal(reactionSetFor({ postType: "story", isNsfw: false }), "story");
  assert.equal(reactionSetFor({ postType: "vent", isNsfw: true }), "after_dark");
  assert.equal(reactionSetFor({ postType: "story", isNsfw: true }), "after_dark");
  assert.equal(reactionSetFor({}), "vent");
  assert.equal(reactionSetFor({ postType: null, isNsfw: null }), "vent");
});

test("tap: same removes, another switches", () => {
  assert.equal(reactionAfterTap(null, "vent.hug"), "vent.hug");
  assert.equal(reactionAfterTap("vent.hug", "vent.hug"), null);
  assert.equal(reactionAfterTap("vent.hug", "vent.same"), "vent.same");
});

test("optimistic counts move with the viewer's reaction", () => {
  let s = emptyReactionSummary("vent");
  s = { ...s, counts: { ...s.counts, "vent.hug": 2 } };
  const a = applyViewerReaction(s, "vent.same");
  assert.equal(a.counts["vent.same"], 1);
  assert.equal(a.counts["vent.hug"], 2);
  assert.equal(a.viewerReaction, "vent.same");
  const b = applyViewerReaction(a, "vent.hug");
  assert.equal(b.counts["vent.same"], 0);
  assert.equal(b.counts["vent.hug"], 3);
  const c = applyViewerReaction(b, null);
  assert.equal(c.counts["vent.hug"], 2);
  assert.equal(c.viewerReaction, null);
  assert.equal(totalReactions(c), 2);
  // A key from another set is ignored.
  assert.equal(applyViewerReaction(c, "after_dark.hot"), c);
});

test("summaries from the database keep only the current set", () => {
  const s = normaliseReactionSummary({
    reaction_set: "after_dark",
    counts: { "after_dark.hot": 3, "vent.hug": 9, "after_dark.wow": "2", junk: 1 },
    viewer_reaction: "vent.hug",
  });
  assert.equal(s.set, "after_dark");
  assert.deepEqual(s.counts, {
    "after_dark.hot": 3, "after_dark.into_it": 0, "after_dark.wow": 2, "after_dark.encore": 0,
  });
  assert.equal(s.viewerReaction, null);
  assert.equal(normaliseReactionSummary(null, "story").set, "story");
  assert.equal(normaliseReactionSummary({ reaction_set: "nope" }).set, "vent");
});

test("notification text uses the label", () => {
  assert.equal(reactionNotificationText("sal", "vent.hug"), "sal reacted Hug to your post");
  assert.equal(reactionNotificationText("sal", "story.more_please"), "sal reacted More please to your post");
  assert.equal(reactionNotificationText("sal", null), "sal reacted to your post");
});
