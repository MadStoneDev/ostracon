/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { destinationFor, ownSitePath } from "./routes.ts";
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

test("only Ostracon+ opens the website; pages without a screen say so in the app (F.37)", () => {
  for (const p of ["/admin", "/admin/reports", "/profile/analytics", "/nowhere"]) {
    assert.deepEqual(destinationFor(p), { kind: "app", href: "/unavailable" }, p);
  }
  assert.deepEqual(destinationFor("/terms-of-service"), { kind: "app", href: "/legal/terms" });
  assert.deepEqual(destinationFor("/privacy-policy"), { kind: "app", href: "/legal/privacy" });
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
  // F.39: Drafts and a profile's communities are pages, not profile tabs.
  assert.deepEqual(destinationFor("/profile/drafts"), { kind: "app", href: "/drafts" });
  assert.deepEqual(destinationFor("/profile/sal_marin/communities"), { kind: "app", href: "/profile/sal_marin/communities" });
  assert.deepEqual(destinationFor("/profile/sal_marin?tab=communities"), { kind: "app", href: "/profile/sal_marin/communities" });
  assert.deepEqual(destinationFor("/profile/sal_marin?tab=drafts"), { kind: "app", href: "/drafts" });
  assert.deepEqual(destinationFor("/post/new?thread=night-shifts&part=4"), { kind: "app", href: "/write?thread=night-shifts&part=4" });
  assert.deepEqual(destinationFor("/post/new"), { kind: "app", href: "/write" });
  assert.deepEqual(destinationFor("/story/new"), { kind: "app", href: "/story/new" });
  assert.deepEqual(destinationFor(`/story/${id}/edit`), { kind: "app", href: `/story/${id}/edit` });
});

test("communities' tools, appeals and threads open in the app (F.28)", () => {
  assert.deepEqual(destinationFor("/connect/night-shift/settings"), { kind: "app", href: "/community/night-shift/manage" });
  assert.deepEqual(destinationFor("/connect/night-shift/moderation"), { kind: "app", href: "/community/night-shift/reports" });
  assert.deepEqual(destinationFor("/connect/night-shift/analytics"), { kind: "app", href: "/community/night-shift/analytics" });
  assert.deepEqual(destinationFor("/appeal"), { kind: "app", href: "/appeals" });
  assert.deepEqual(destinationFor(`/appeal/report/${id}`), { kind: "app", href: `/appeals/report/${id}` });
  assert.deepEqual(destinationFor(`/appeal/warning/${id}`), { kind: "app", href: "/appeals" });
  assert.deepEqual(destinationFor("/profile/sal_marin/series/night-shifts"), { kind: "app", href: "/profile/sal_marin/series/night-shifts" });
});

test("/explore is the home feed; the old /explore/trending isn't special (F.29)", () => {
  assert.deepEqual(destinationFor("/explore"), { kind: "app", href: "/" });
  assert.deepEqual(destinationFor("/explore/trending"), { kind: "app", href: "/unavailable" });
});

test("a scheduled post moved back to drafts opens the draft in Write (F.31)", () => {
  const base = { id: "n", actor_id: null, comment_id: null, read: false, created_at: null };
  const href = notificationHref({ ...base, type: "scheduled_unpublished", fragment_id: id });
  assert.deepEqual(destinationFor(href), { kind: "app", href: `/write?draft=${id}` });
});

test("links to our own site open in the app; everyone else's in the browser (F.37)", () => {
  const site = "https://staging.example:3000";
  assert.equal(ownSitePath("https://ostracon.app/post/1#comment-2", site), "/post/1#comment-2");
  assert.equal(ownSitePath("https://www.ostracon.app", site), "/");
  assert.equal(ownSitePath("http://staging.example:3000/connect/a?x=1", site), "/connect/a?x=1");
  assert.equal(ownSitePath("/tag/rain", site), "/tag/rain");
  for (const h of ["https://ostracon.app.evil.com/post/1", "https://example.com/ostracon.app", "https://notostracon.app/", "//example.com/a", "mailto:a@b.c"]) {
    assert.equal(ownSitePath(h, site), null, h);
  }
});
