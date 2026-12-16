// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COMMENTS_TAB,
  REACTIONS_TAB,
  decodePeopleCursor,
  peopleTabLabel,
  placeholderPeopleTabs,
  encodePeopleCursor,
  isPeopleTab,
  peoplePageSize,
  peopleTabs,
} from "../src/post-people.ts";

test("tabs: All, then reactions most used first, then Comments, then Reposts", () => {
  const tabs = peopleTabs({ reactions: 11, comments: 9, hug: "3", fire: 5, joy: 3, angry: -1, "vent.hug": 4, reposts: 2 });
  assert.deepEqual(
    tabs.map((t) => [t.key, t.label, t.emoji, t.count]),
    [
      ["reactions", "All", null, 11],
      ["fire", "Fire", "🔥", 5],
      ["hug", "Hug", "🫂", 3], // ties: picker order (Support before Funny)
      ["joy", "Tears of joy", "😂", 3],
      ["comments", "Comments", null, 9],
      ["reposts", "Reposts", null, 2],
    ],
  );
  assert.deepEqual(peopleTabs(null).map((t) => t.key), ["reactions", "comments", "reposts"]);
  // The tab asked for stays, even with nobody left in it.
  assert.deepEqual(peopleTabs({}, "cry").map((t) => [t.key, t.count]), [
    ["reactions", 0],
    ["cry", 0],
    ["comments", 0],
    ["reposts", 0],
  ]);
});

test("placeholder tabs and labels before the counts load", () => {
  assert.deepEqual(placeholderPeopleTabs(REACTIONS_TAB), [{ key: "reactions", label: "All", emoji: null, count: 0 }]);
  assert.deepEqual(placeholderPeopleTabs("hug"), [{ key: "hug", label: "Hug", emoji: "🫂", count: 0 }]);
  assert.equal(peopleTabLabel(COMMENTS_TAB), "Comments");
  assert.equal(peopleTabLabel("reposts"), "Reposts");
});

test("tab: all, comments, reposts or any reaction key", () => {
  assert.equal(isPeopleTab(REACTIONS_TAB), true);
  assert.equal(isPeopleTab(COMMENTS_TAB), true);
  assert.equal(isPeopleTab("reposts"), true);
  assert.equal(isPeopleTab("hug"), true);
  assert.equal(isPeopleTab("vent.hug"), false);
  assert.equal(isPeopleTab("nope"), false);
  assert.equal(isPeopleTab(undefined), false);
});

test("page size: default 30, clamped to 1..50", () => {
  assert.equal(peoplePageSize(undefined), 30);
  assert.equal(peoplePageSize("abc"), 30);
  assert.equal(peoplePageSize("2.5"), 30);
  assert.equal(peoplePageSize("0"), 1);
  assert.equal(peoplePageSize("500"), 50);
  assert.equal(peoplePageSize("12"), 12);
});

test("cursor round-trips and rejects junk", () => {
  const c = { at: "2026-12-10T01:02:03.456789+00:00", userId: "aaaaaaaa-0000-0000-0000-000000019001" };
  assert.deepEqual(decodePeopleCursor(encodePeopleCursor(c)), c);
  assert.deepEqual(decodePeopleCursor(`-infinity_${c.userId}`), { at: "-infinity", userId: c.userId });
  assert.equal(decodePeopleCursor("nope"), null);
  assert.equal(decodePeopleCursor(`garbage_${c.userId}`), null);
  assert.equal(decodePeopleCursor(`${c.at}_not-a-uuid`), null);
  assert.equal(decodePeopleCursor(42), null);
});
