// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ADD_ACCOUNT_PATH,
  AFTER_SWITCH_PATH,
  isAddMode,
  isAnnouncement,
  shouldReloadFor,
  signOutLabel,
  unreadBadge,
} from "./switching.ts";
import { countUnreadConversations, switcherUnread } from "@ostracon/shared/unread-counts";

test("switching lands on the home feed; adding opens SignIn in add mode", () => {
  assert.equal(AFTER_SWITCH_PATH, "/explore");
  assert.equal(ADD_ACCOUNT_PATH, "/auth?add=1");
  assert.equal(isAddMode("1"), true);
  assert.equal(isAddMode(["true"]), true);
  assert.equal(isAddMode(undefined), false);
  assert.equal(isAddMode("0"), false);
});

test("a tab showing another account reloads", () => {
  const a = "aaaaaaaa-0000-0000-0000-000000000001";
  const b = "aaaaaaaa-0000-0000-0000-000000000002";
  assert.equal(shouldReloadFor(a, { type: "active", id: b }), true);
  assert.equal(shouldReloadFor(a, { type: "active", id: a }), false);
  assert.equal(shouldReloadFor(null, { type: "active", id: a }), true, "a signed-out tab follows a sign-in");
  assert.equal(shouldReloadFor(a, { type: "active", id: null }), true, "a signed-in tab follows a sign-out");
  assert.equal(shouldReloadFor(null, { type: "active", id: null }), false);
  assert.equal(isAnnouncement({ type: "active", id: a }), true);
  assert.equal(isAnnouncement({ type: "active", id: 3 }), false);
  assert.equal(isAnnouncement("active"), false);
});

test("sign out names the account only when there are several", () => {
  assert.equal(signOutLabel("nora", true), "Sign out of @nora");
  assert.equal(signOutLabel("nora", false), "Sign out");
  assert.equal(signOutLabel(null, true), "Sign out");
});

test("unread badges for the other accounts", () => {
  assert.equal(unreadBadge(0), null);
  assert.equal(unreadBadge(undefined), null);
  assert.equal(unreadBadge(7), "7");
  assert.equal(unreadBadge(140), "99+");
  assert.equal(switcherUnread({ notifications: 3, messages: 2 }), 5);
  assert.equal(switcherUnread({ notifications: -1, messages: 2 }), 2);
});

test("unread conversations: newer messages than last read", () => {
  const rows = [
    { last_read_at: "2026-12-01T10:00:00Z", conversations: { last_message_at: "2026-12-01T11:00:00Z" } },
    { last_read_at: "2026-12-01T12:00:00Z", conversations: [{ last_message_at: "2026-12-01T11:00:00Z" }] },
    { last_read_at: null, conversations: { last_message_at: "2026-12-01T09:00:00Z" } },
    { last_read_at: null, conversations: { last_message_at: null } },
    { last_read_at: null, conversations: null },
  ];
  assert.equal(countUnreadConversations(rows), 2);
  assert.equal(countUnreadConversations(null), 0);
});
