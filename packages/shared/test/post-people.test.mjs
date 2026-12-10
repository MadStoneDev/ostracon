// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COMMENTS_TAB,
  decodePeopleCursor,
  encodePeopleCursor,
  isPeopleTab,
  peoplePageSize,
  peopleTabs,
} from "../src/post-people.ts";

test("tabs: Comments first, then the set's reactions with counts", () => {
  const tabs = peopleTabs("vent", { comments: 9, "vent.hug": "3", "story.gripping": 4, "vent.same": -1 });
  assert.deepEqual(
    tabs.map((t) => [t.key, t.label, t.count]),
    [
      ["comments", "Comments", 9],
      ["vent.heard", "Heard", 0],
      ["vent.hug", "Hug", 3],
      ["vent.same", "Same", 0],
      ["vent.strength", "Strength", 0],
      ["reposts", "Reposts", 0],
    ],
  );
  assert.equal(tabs[0].icon, null);
  assert.equal(tabs[2].icon, "heart");
  assert.equal(tabs[5].icon, null);
  assert.equal(peopleTabs("story", null).length, 6);
  assert.equal(peopleTabs("vent", { reposts: 2 }).at(-1).count, 2);
});

test("tab: comments, reposts or a reaction in the post's set", () => {
  assert.equal(isPeopleTab(COMMENTS_TAB, "vent"), true);
  assert.equal(isPeopleTab("reposts", "story"), true);
  assert.equal(isPeopleTab("vent.hug", "vent"), true);
  assert.equal(isPeopleTab("vent.hug", "after_dark"), false);
  assert.equal(isPeopleTab("nope", "vent"), false);
  assert.equal(isPeopleTab(undefined, "vent"), false);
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
