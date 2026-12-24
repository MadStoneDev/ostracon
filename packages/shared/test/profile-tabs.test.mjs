// Run with: npm test --workspace packages/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decodeProfileCursor,
  draftContext,
  draftKind,
  encodeProfileCursor,
  communitiesLinkLabel,
  isProfileTab,
  movedProfileTab,
  profileListLimit,
  profileTabs,
  showsReactedPosts,
} from "../src/profile-tabs.ts";

test("three tabs (F.39); Reacted shows to visitors unless its owner hid it", () => {
  assert.deepEqual(profileTabs(false), ["posts", "stories", "reacted"]);
  assert.deepEqual(profileTabs(false, false), ["posts", "stories"]);
  assert.deepEqual(profileTabs(true), ["posts", "stories", "reacted"]);
  assert.deepEqual(profileTabs(true, false), ["posts", "stories", "reacted"], "your own Reacted is always yours to see");
  assert.equal(isProfileTab("drafts"), false);
  assert.equal(isProfileTab("communities"), false);
});

test("Drafts and Communities are pages now; old ?tab= links go there", () => {
  assert.equal(movedProfileTab("drafts", "sal"), "/profile/drafts");
  assert.equal(movedProfileTab("communities", "sal"), "/profile/sal/communities");
  assert.equal(movedProfileTab("reacted", "sal"), null);
  assert.equal(movedProfileTab(undefined, "sal"), null);
  assert.equal(communitiesLinkLabel(1), "1 community");
  assert.equal(communitiesLinkLabel(3), "3 communities");
  assert.equal(communitiesLinkLabel(0), "0 communities");
});

test("Show posts I've reacted to is on unless set to false", () => {
  assert.equal(showsReactedPosts(null), true);
  assert.equal(showsReactedPosts({}), true);
  assert.equal(showsReactedPosts({ show_reacted_posts: true }), true);
  assert.equal(showsReactedPosts({ show_reacted_posts: false }), false);
});

test("cursors round-trip and junk is ignored", () => {
  const c = { at: "2026-12-10T01:02:03.456Z", id: "f9f9f9f9-0000-0000-0000-000000020001" };
  assert.deepEqual(decodeProfileCursor(encodeProfileCursor(c)), c);
  // Microseconds and the offset are kept; a "+" turned into a space is put back.
  const pg = { at: "2026-12-10T01:02:03.123456+00:00", id: c.id };
  assert.deepEqual(decodeProfileCursor(encodeProfileCursor(pg)), pg);
  assert.deepEqual(decodeProfileCursor(`2026-12-10T01:02:03.123456 00:00_${c.id}`), pg);
  for (const bad of [null, "", "nope", "2026-12-10_notauuid", "notadate_f9f9f9f9-0000-0000-0000-000000020001"]) {
    assert.equal(decodeProfileCursor(bad), null, String(bad));
  }
});

test("limit: 1 to 40, default 20", () => {
  assert.equal(profileListLimit(null), 20);
  assert.equal(profileListLimit("0"), 1);
  assert.equal(profileListLimit("500"), 40);
  assert.equal(profileListLimit("x"), 20);
});

test("draft kinds and their line", () => {
  assert.equal(draftKind({ story_id: "s" }), "chapter");
  assert.equal(draftKind({ series_slug: "t" }), "thread");
  assert.equal(draftKind({}), "post");
  assert.equal(draftContext({ kind: "chapter", storyTitle: "Salt Letters", seriesTitle: null }), "Chapter of Salt Letters");
  assert.equal(draftContext({ kind: "thread", storyTitle: null, seriesTitle: "Nights" }), "Thread: Nights");
  assert.equal(draftContext({ kind: "post", storyTitle: null, seriesTitle: null }), "Post");
});
