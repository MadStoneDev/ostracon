// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { isFullScreenPage, pageTitleFor } from "./shell.ts";

test("the TopBar names the page", () => {
  assert.equal(pageTitleFor("/explore"), "Feed");
  assert.equal(pageTitleFor("/explore?tab=discover"), "Feed");
  assert.equal(pageTitleFor("/connect"), "Connect");
  assert.equal(pageTitleFor("/connect/night-shift"), "Community");
  assert.equal(pageTitleFor("/tag/night-shift"), "#night-shift");
  assert.equal(pageTitleFor("/notifications"), "Notifications");
  assert.equal(pageTitleFor("/messages"), "Messages");
  assert.equal(pageTitleFor("/messages/abc"), "Messages");
  assert.equal(pageTitleFor("/settings"), "Settings");
  assert.equal(pageTitleFor("/settings/security"), "Security");
  assert.equal(pageTitleFor("/settings/subscription"), "Ostracon+");
  assert.equal(pageTitleFor("/profile/sal/followers"), "Followers");
  assert.equal(pageTitleFor("/profile/sal"), "Profile");
  assert.equal(pageTitleFor("/somewhere-else"), "Ostracon");
  assert.equal(pageTitleFor(null), "Ostracon");
});

test("Write, New message and a conversation open full screen", () => {
  assert.equal(isFullScreenPage("/post/new"), true);
  assert.equal(isFullScreenPage("/post/new?community=night"), true);
  assert.equal(isFullScreenPage("/post/abc/edit"), true);
  assert.equal(isFullScreenPage("/messages/new"), true);
  assert.equal(isFullScreenPage("/messages/abc-123"), true);
  assert.equal(isFullScreenPage("/messages"), false);
  assert.equal(isFullScreenPage("/post/abc"), false);
});
