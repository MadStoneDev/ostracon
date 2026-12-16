// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COMMENTS_TAB,
  decodePeopleCursor,
  firstReactionTab,
  encodePeopleCursor,
  isPeopleTab,
  peoplePageSize,
  peopleTabs,
} from "../src/post-people.ts";

test("tabs: Comments, then reactions most used first, then Reposts", () => {
  const tabs = peopleTabs({ comments: 9, hug: "3", fire: 5, joy: 3, angry: -1, "vent.hug": 4, reposts: 2 });
  assert.deepEqual(
    tabs.map((t) => [t.key, t.label, t.emoji, t.count]),
    [
      ["comments", "Comments", null, 9],
      ["fire", "Fire", "🔥", 5],
      ["hug", "Hug", "🫂", 3], // ties: picker order (Support before Funny)
      ["joy", "Tears of joy", "😂", 3],
      ["reposts", "Reposts", null, 2],
    ],
  );
  assert.deepEqual(peopleTabs(null).map((t) => t.key), ["comments", "reposts"]);
  // The tab asked for stays, even with nobody left in it.
  assert.deepEqual(peopleTabs({}, "cry").map((t) => [t.key, t.count]), [["comments", 0], ["cry", 0], ["reposts", 0]]);
  assert.equal(firstReactionTab(tabs), "fire");
  assert.equal(firstReactionTab(peopleTabs(null)), COMMENTS_TAB);
});

test("tab: comments, reposts or any reaction key", () => {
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
