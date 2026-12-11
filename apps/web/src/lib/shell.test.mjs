// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { hasBackButton, isFullScreenPage, pageTitleFor } from "./shell.ts";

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
  assert.equal(isFullScreenPage("/messages/abc-123/add"), true);
  assert.equal(isFullScreenPage("/messages/abc-123/other"), false);
  assert.equal(isFullScreenPage("/messages"), false);
  assert.equal(isFullScreenPage("/post/abc"), false);
});

test("the post page has Back in the top bar (board decision); Write and edit don't", () => {
  assert.equal(hasBackButton("/post/abc"), true);
  assert.equal(hasBackButton("/post/abc?comment=1"), true);
  assert.equal(hasBackButton("/post/new"), false);
  assert.equal(hasBackButton("/post/abc/edit"), false);
  assert.equal(hasBackButton("/explore"), false);
});
