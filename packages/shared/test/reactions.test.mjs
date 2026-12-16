// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  REACTIONS,
  REACTION_GROUPS,
  REACTION_KEYS,
  SENSITIVE_REACTION_GROUPS,
  STARTER_REACTIONS,
  applyViewerReaction,
  emptyReactionSummary,
  isReactionAllowed,
  isReactionKey,
  normaliseReactionSummary,
  quickReactions,
  rankReactions,
  reactionAfterTap,
  reactionByKey,
  reactionCount,
  reactionGroupsFor,
  reactionNotificationText,
  totalReactions,
} from "../src/reactions.ts";

test("one curated set of 31 in six groups", () => {
  assert.deepEqual(
    REACTION_GROUPS.map((g) => [g.id, g.name, g.reactions.map((r) => r.emoji).join(" ")]),
    [
      ["support", "Support", "🫂 ❤️ 🤍 🙏 💪 🌱"],
      ["relate", "Relate", "😔 🥲 😢 😮‍💨 🫠 💯"],
      ["agree", "Agree", "👍 🙌 👏 ✅"],
      ["funny", "Funny", "😂 😅 🤣 🙃 😆 😹"],
      ["wow", "Wow", "😮 🤯 👀 🔥 ✨"],
      ["fed_up", "Fed up with them", "😤 😠 🙄 😒"],
    ],
  );
  assert.equal(REACTIONS.length, 31);
  assert.equal(new Set(REACTION_KEYS).size, 31);
  assert.equal(new Set(REACTIONS.map((r) => r.emoji)).size, 31);
  for (const r of REACTIONS) {
    // Stable keys are plain names, never emoji; every reaction has a label.
    assert.match(r.key, /^[a-z][a-z_]*$/, r.key);
    assert.ok(r.label.length > 0, r.key);
    assert.equal(reactionByKey(r.key), r);
  }
});

test("must match the keys migration 029 allows, in the same order and groups", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/029_reactions_sensitive.sql", import.meta.url), "utf8");
  const quoted = (body) => [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  const keys = sql.match(/FUNCTION public\.reaction_keys\(\)[\s\S]*?ARRAY\[([\s\S]*?)\]/);
  assert.ok(keys, "reaction_keys() in 029");
  assert.deepEqual(quoted(keys[1]), [...REACTION_KEYS]);
  for (const g of REACTION_GROUPS) {
    const m = sql.match(new RegExp(`WHEN p_key = ANY \\(ARRAY\\[([^\\]]*)\\]\\) THEN '${g.id}'`));
    assert.ok(m, `group ${g.id} in reaction_group()`);
    assert.deepEqual(quoted(m[1]), g.reactions.map((r) => r.key), g.id);
  }
});

test("keys are checked", () => {
  assert.equal(isReactionKey("hug"), true);
  assert.equal(isReactionKey("vent.hug"), false);
  assert.equal(isReactionKey("🫂"), false);
  assert.equal(isReactionKey(""), false);
  assert.equal(isReactionKey(null), false);
  assert.equal(reactionByKey("nope"), null);
});

test("starters: 🫂 😔 ❤️, all fine on sensitive posts", () => {
  assert.deepEqual(STARTER_REACTIONS.map((k) => reactionByKey(k).emoji), ["🫂", "😔", "❤️"]);
  for (const k of STARTER_REACTIONS) assert.equal(isReactionAllowed(k, { isSensitive: true }), true);
});

test("sensitive posts take Support and Relate only", () => {
  assert.deepEqual([...SENSITIVE_REACTION_GROUPS], ["support", "relate"]);
  assert.deepEqual(reactionGroupsFor({ isSensitive: true }).map((g) => g.id), ["support", "relate"]);
  assert.equal(reactionGroupsFor({ isSensitive: false }).length, 6);
  assert.equal(isReactionAllowed("hug", { isSensitive: true }), true);
  assert.equal(isReactionAllowed("hundred", { isSensitive: true }), true);
  assert.equal(isReactionAllowed("joy", { isSensitive: true }), false);
  assert.equal(isReactionAllowed("angry", { isSensitive: true }), false);
  assert.equal(isReactionAllowed("joy", { isSensitive: false }), true);
  assert.equal(isReactionAllowed("joy", {}), true);
  assert.equal(isReactionAllowed("nope", {}), false);
});

test("tap: same removes, another switches (one per person)", () => {
  assert.equal(reactionAfterTap(null, "hug"), "hug");
  assert.equal(reactionAfterTap("hug", "hug"), null);
  assert.equal(reactionAfterTap("hug", "joy"), "joy");
});

test("ranking: most used first, ties in picker order, four at most", () => {
  assert.deepEqual(
    rankReactions([
      { key: "joy", count: 2 },
      { key: "fire", count: 5 },
      { key: "hug", count: 2 },
      { key: "cry", count: 0 },
      { key: "clap", count: 1 },
      { key: "eyes", count: 1 },
    ]),
    [
      { key: "fire", count: 5 },
      { key: "hug", count: 2 },
      { key: "joy", count: 2 },
      { key: "clap", count: 1 },
    ],
  );
});

test("optimistic summary moves with the viewer's reaction", () => {
  let s = { total: 3, top: [{ key: "hug", count: 2 }, { key: "joy", count: 1 }], viewerReaction: null };
  const a = applyViewerReaction(s, "cry");
  assert.equal(a.total, 4);
  assert.equal(a.viewerReaction, "cry");
  assert.equal(reactionCount(a, "cry"), 1);
  const b = applyViewerReaction(a, "hug");
  assert.equal(b.total, 4);
  assert.equal(reactionCount(b, "hug"), 3);
  assert.equal(reactionCount(b, "cry"), 0);
  assert.deepEqual(b.top.map((t) => t.key), ["hug", "joy"]);
  const c = applyViewerReaction(b, null);
  assert.equal(totalReactions(c), 3);
  assert.equal(reactionCount(c, "hug"), 2);
  assert.equal(c.viewerReaction, null);
  // Unknown keys and no-ops leave it alone.
  assert.equal(applyViewerReaction(c, "vent.hug"), c);
  assert.equal(applyViewerReaction(c, null), c);
  // A reaction outside the top four only moves the total.
  s = {
    total: 10,
    top: [{ key: "hug", count: 3 }, { key: "joy", count: 3 }, { key: "fire", count: 2 }, { key: "cry", count: 1 }],
    viewerReaction: "eyes",
  };
  const d = applyViewerReaction(s, null);
  assert.equal(d.total, 9);
  assert.deepEqual(d.top, s.top);
});

test("summaries from the database or the API", () => {
  const s = normaliseReactionSummary({
    total: 12,
    top: [
      { key: "joy", count: 2 },
      { key: "hug", count: "5" },
      { key: "vent.hug", count: 9 },
      { key: "fire", count: 0 },
      null,
    ],
    viewer_reaction: "hug",
  });
  assert.deepEqual(s, { total: 12, top: [{ key: "hug", count: 5 }, { key: "joy", count: 2 }], viewerReaction: "hug" });
  assert.equal(normaliseReactionSummary({ viewerReaction: "joy" }).viewerReaction, "joy");
  assert.equal(normaliseReactionSummary({ viewer_reaction: "vent.hug" }).viewerReaction, null);
  // The total is never below what the top four add up to.
  assert.equal(normaliseReactionSummary({ total: 1, top: [{ key: "hug", count: 3 }] }).total, 3);
  assert.deepEqual(normaliseReactionSummary(null), emptyReactionSummary());
});

test("quick reactions: top first, then starters, then yours, up to four", () => {
  assert.deepEqual(quickReactions(emptyReactionSummary()), ["hug", "pensive", "red_heart"]);
  assert.deepEqual(
    quickReactions({ total: 3, top: [{ key: "joy", count: 3 }], viewerReaction: null }),
    ["joy", "hug", "pensive", "red_heart"],
  );
  assert.deepEqual(
    quickReactions({ total: 3, top: [{ key: "joy", count: 2 }, { key: "hug", count: 1 }], viewerReaction: null }),
    ["joy", "hug", "pensive", "red_heart"],
  );
  assert.deepEqual(
    quickReactions({ total: 1, top: [], viewerReaction: "fire" }),
    ["hug", "pensive", "red_heart", "fire"],
  );
  const full = [
    { key: "joy", count: 4 }, { key: "hug", count: 3 }, { key: "fire", count: 2 }, { key: "cry", count: 2 },
  ];
  assert.deepEqual(quickReactions({ total: 12, top: full, viewerReaction: "eyes" }), ["joy", "hug", "fire", "eyes"]);
  assert.deepEqual(quickReactions({ total: 11, top: full, viewerReaction: "fire" }), ["joy", "hug", "fire", "cry"]);
});

test("notification text shows the emoji, never the post", () => {
  assert.equal(reactionNotificationText("Priya", "hug"), "Priya reacted 🫂 to your post");
  assert.equal(reactionNotificationText("sal", "fire"), "sal reacted 🔥 to your post");
  assert.equal(reactionNotificationText("sal", "vent.hug"), "sal reacted to your post");
  assert.equal(reactionNotificationText("sal", null), "sal reacted to your post");
});
