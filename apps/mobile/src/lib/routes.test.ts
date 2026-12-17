/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { destinationFor } from "./routes.ts";
import { notificationHref } from "@ostracon/shared/notifications";

const id = "123e4567-e89b-42d3-a456-426614174000";
const id2 = "223e4567-e89b-42d3-a456-426614174000";

test("posts, comments, chats, stories and people open in the app", () => {
  assert.deepEqual(destinationFor(`/post/${id}`), { kind: "app", href: `/post/${id}` });
  assert.deepEqual(destinationFor(`/post/${id}#comment-${id2}`), { kind: "app", href: `/post/${id}?comment=${id2}` });
  assert.deepEqual(destinationFor(`/messages/${id}`), { kind: "app", href: `/messages/${id}` });
  assert.deepEqual(destinationFor(`/story/${id}/${id2}`), { kind: "app", href: `/story/${id}/${id2}` });
  assert.deepEqual(destinationFor("/profile/sal_marin"), { kind: "app", href: "/profile/sal_marin" });
  assert.deepEqual(destinationFor("/connect/serial-fiction"), { kind: "app", href: "/community/serial-fiction" });
  assert.deepEqual(destinationFor(`https://ostracon.app/post/${id}`), { kind: "app", href: `/post/${id}` });
});

test("pages the app doesn't have go to the website", () => {
  assert.deepEqual(destinationFor("/settings/subscription"), { kind: "web", path: "/settings/subscription" });
  assert.deepEqual(destinationFor("/settings/muted-words"), { kind: "app", href: "/settings/muted-words" });
  assert.deepEqual(destinationFor("/welcome"), { kind: "app", href: "/welcome" });
  assert.deepEqual(destinationFor("javascript:alert(1)"), { kind: "app", href: "/" });
  assert.deepEqual(destinationFor(null), { kind: "app", href: "/" });
});

test("website pages the app has screens for open in the app (F.34)", () => {
  const id = "11111111-2222-3333-4444-555555555555";
  assert.deepEqual(destinationFor("https://ostracon.app/tag/night-shift"), { kind: "app", href: "/tag/night-shift" });
  assert.deepEqual(destinationFor(`/post/${id}/likes`), { kind: "app", href: `/post/${id}` });
  for (const p of ["/settings/notifications", "/settings/people", "/settings/profile", "/settings/security", "/settings/accounts"]) {
    assert.deepEqual(destinationFor(p), { kind: "app", href: p });
  }
  assert.deepEqual(destinationFor("/settings/content"), { kind: "app", href: "/settings/tags" });
  assert.deepEqual(destinationFor("/profile/edit"), { kind: "app", href: "/settings/profile" });
  assert.deepEqual(destinationFor("/post/new"), { kind: "app", href: "/write" });
  assert.deepEqual(destinationFor("/messages/new"), { kind: "app", href: "/messages/new" });
  // Still the website: Ostracon+ and your stats.
  assert.deepEqual(destinationFor("/profile/analytics"), { kind: "web", path: "/profile/analytics" });
});

test("every notification the web links somewhere has a destination", () => {
  const base = { id: "n", actor_id: null, fragment_id: null, comment_id: null, read: false, created_at: null };
  assert.equal(destinationFor(notificationHref({ ...base, type: "reaction", fragment_id: id })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "message", conversation_id: id })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "follow", actor: { username: "sal", avatar_url: null } })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "appeal_approved" })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "moderation_action" })).kind, "app");
});

test("Help, Saved and the story editor open in the app (F.27)", () => {
  assert.deepEqual(destinationFor("/support"), { kind: "app", href: "/support" });
  assert.deepEqual(destinationFor("/support/contact?reason=age"), { kind: "app", href: "/support" });
  assert.deepEqual(destinationFor("/profile/saved"), { kind: "app", href: "/saved" });
  assert.deepEqual(destinationFor("/story/new"), { kind: "app", href: "/story/new" });
  assert.deepEqual(destinationFor(`/story/${id}/edit`), { kind: "app", href: `/story/${id}/edit` });
});

test("communities' tools, appeals and threads open in the app (F.28)", () => {
  assert.deepEqual(destinationFor("/connect/night-shift/settings"), { kind: "app", href: "/community/night-shift/manage" });
  assert.deepEqual(destinationFor("/connect/night-shift/moderation"), { kind: "app", href: "/community/night-shift/reports" });
  assert.deepEqual(destinationFor("/connect/night-shift/analytics"), { kind: "app", href: "/community/night-shift/analytics" });
  assert.deepEqual(destinationFor("/appeal"), { kind: "app", href: "/appeal" });
  assert.deepEqual(destinationFor(`/appeal/report/${id}`), { kind: "app", href: `/appeal/report/${id}` });
  assert.deepEqual(destinationFor(`/appeal/warning/${id}`), { kind: "web", path: `/appeal/warning/${id}` });
  assert.deepEqual(destinationFor("/profile/sal_marin/series/night-shifts"), { kind: "app", href: "/profile/sal_marin/series/night-shifts" });
});

test("/explore is the home feed; the old /explore/trending isn't special (F.29)", () => {
  assert.deepEqual(destinationFor("/explore"), { kind: "app", href: "/" });
  assert.deepEqual(destinationFor("/explore/trending"), { kind: "web", path: "/explore/trending" });
});

test("a scheduled post moved back to drafts opens the draft in Write (F.31)", () => {
  const base = { id: "n", actor_id: null, comment_id: null, read: false, created_at: null };
  const href = notificationHref({ ...base, type: "scheduled_unpublished", fragment_id: id });
  assert.deepEqual(destinationFor(href), { kind: "app", href: `/write?draft=${id}` });
});
