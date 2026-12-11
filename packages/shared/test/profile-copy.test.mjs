// Run with: npm test --workspace packages/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FOLLOW_LIST_LIMIT_NOTE,
  communitiesEmpty,
  followListEmpty,
  followTabLabel,
  muteToast,
  personSubtitle,
  postsEmpty,
} from "../src/profile-copy.ts";

test("empty tabs speak to the owner or name the handle", () => {
  assert.deepEqual(postsEmpty(true, "sal"), { title: "You haven't posted yet", action: "Start writing" });
  assert.equal(postsEmpty(false, "sal").title, "@sal hasn't posted yet");
  assert.equal(communitiesEmpty(false, "sal").action, undefined);
});

test("follower lists", () => {
  assert.equal(followListEmpty("followers", false, "sal"), "No one follows @sal yet.");
  assert.equal(followListEmpty("following", true, "sal"), "You don't follow anyone yet.");
  assert.equal(followTabLabel("followers", "1", 1), "1 follower");
  assert.equal(followTabLabel("following", "1.2k", 1200), "1.2k following");
  assert.equal(FOLLOW_LIST_LIMIT_NOTE, "Showing the 500 most recent.");
});

test("a row's second line and the mute toast", () => {
  assert.equal(personSubtitle("sal", "  Night owl "), "@sal · Night owl");
  assert.equal(personSubtitle("sal", null), "@sal");
  assert.equal(muteToast("sal", true), "Muted @sal. Their posts won't show in your feeds.");
  assert.equal(muteToast("sal", false), "Unmuted @sal");
});
