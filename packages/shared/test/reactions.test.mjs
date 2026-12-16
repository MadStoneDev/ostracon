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
  reactionBarSlots,
  reactionSlotLabel,
  sensitivePickerNote,
  viewerReactionCount,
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

const bar = (summary) => reactionBarSlots(summary).map((s) => [s.key, s.count, s.starter, s.mine]);

test("bar: the top three, starters filling in, yours added only for you", () => {
  // Nobody yet: the three starters, faint, no counts.
  assert.deepEqual(bar(emptyReactionSummary()), [
    ["hug", 0, true, false], ["pensive", 0, true, false], ["red_heart", 0, true, false],
  ]);
  // Fewer than three kinds: used first with counts, then the starters it hasn't got.
  assert.deepEqual(bar({ total: 3, top: [{ key: "joy", count: 3 }], viewerReaction: null }), [
    ["joy", 3, false, false], ["hug", 0, true, false], ["pensive", 0, true, false],
  ]);
  assert.deepEqual(bar({ total: 3, top: [{ key: "joy", count: 2 }, { key: "hug", count: 1 }], viewerReaction: "hug" }), [
    ["joy", 2, false, false], ["hug", 1, false, true], ["pensive", 0, true, false],
  ]);
  const full = [
    { key: "joy", count: 4 }, { key: "hug", count: 3 }, { key: "fire", count: 2 }, { key: "cry", count: 2 },
  ];
  // Yours in the top three: that pill is yours, still three.
  assert.deepEqual(bar({ total: 11, top: full, viewerReaction: "fire" }).map((s) => s[0]), ["joy", "hug", "fire"]);
  assert.equal(reactionBarSlots({ total: 11, top: full, viewerReaction: "fire" })[2].mine, true);
  // Yours outside: a fourth pill with its count (from top, or viewerCount).
  assert.deepEqual(bar({ total: 11, top: full, viewerReaction: "cry" }).at(-1), ["cry", 2, false, true]);
  assert.deepEqual(bar({ total: 14, top: full, viewerReaction: "eyes", viewerCount: 2 }).at(-1), ["eyes", 2, false, true]);
  assert.equal(viewerReactionCount({ total: 14, top: full, viewerReaction: "eyes" }), 1);
  assert.equal(viewerReactionCount(emptyReactionSummary()), 0);
});

test("bar: accessible names from the set's labels; the sensitive note", () => {
  const [joy, hug, starter] = reactionBarSlots({
    total: 3, top: [{ key: "joy", count: 2 }, { key: "hug", count: 1 }], viewerReaction: "hug",
  });
  assert.equal(reactionSlotLabel(joy), "Tears of joy, 2");
  assert.equal(reactionSlotLabel(hug), "Hug, 1, your reaction");
  assert.equal(reactionSlotLabel(starter), "Sad");
  assert.equal(sensitivePickerNote("Priya"), "Priya marked this post sensitive, so only support reactions are shown.");
  assert.equal(sensitivePickerNote(null), "This post is marked sensitive, so only support reactions are shown.");
});

test("summaries: viewerCount only when yours is outside the top", () => {
  const top = [{ key: "joy", count: 4 }, { key: "hug", count: 3 }, { key: "fire", count: 2 }, { key: "cry", count: 2 }];
  assert.equal(normaliseReactionSummary({ total: 13, top, viewer_reaction: "eyes", viewer_count: 2 }).viewerCount, 2);
  assert.equal("viewerCount" in normaliseReactionSummary({ total: 11, top, viewer_reaction: "hug", viewer_count: 3 }), false);
  // Picking one outside the top: counted, shown as yours.
  const picked = applyViewerReaction({ total: 11, top, viewerReaction: null }, "eyes");
  assert.equal(picked.viewerReaction, "eyes");
  assert.equal(viewerReactionCount(picked), 1);
});

test("notification text shows the emoji, never the post", () => {
  assert.equal(reactionNotificationText("Priya", "hug"), "Priya reacted 🫂 to your post");
  assert.equal(reactionNotificationText("sal", "fire"), "sal reacted 🔥 to your post");
  assert.equal(reactionNotificationText("sal", "vent.hug"), "sal reacted to your post");
  assert.equal(reactionNotificationText("sal", null), "sal reacted to your post");
});
