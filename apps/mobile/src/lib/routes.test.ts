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
  assert.deepEqual(destinationFor("/appeal"), { kind: "web", path: "/appeal" });
  assert.deepEqual(destinationFor("/settings/subscription"), { kind: "web", path: "/settings/subscription" });
  assert.deepEqual(destinationFor("/settings/muted-words"), { kind: "app", href: "/settings/muted-words" });
  assert.deepEqual(destinationFor("/welcome"), { kind: "app", href: "/welcome" });
  assert.deepEqual(destinationFor("javascript:alert(1)"), { kind: "app", href: "/" });
  assert.deepEqual(destinationFor(null), { kind: "app", href: "/" });
});

test("every notification the web links somewhere has a destination", () => {
  const base = { id: "n", actor_id: null, fragment_id: null, comment_id: null, read: false, created_at: null };
  assert.equal(destinationFor(notificationHref({ ...base, type: "reaction", fragment_id: id })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "message", conversation_id: id })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "follow", actor: { username: "sal", avatar_url: null } })).kind, "app");
  assert.equal(destinationFor(notificationHref({ ...base, type: "appeal_approved" })).kind, "web");
});

test("Help, Saved and the story editor open in the app (F.27)", () => {
  assert.deepEqual(destinationFor("/support"), { kind: "app", href: "/support" });
  assert.deepEqual(destinationFor("/support/contact?reason=age"), { kind: "app", href: "/support" });
  assert.deepEqual(destinationFor("/profile/saved"), { kind: "app", href: "/saved" });
  assert.deepEqual(destinationFor("/story/new"), { kind: "app", href: "/story/new" });
  assert.deepEqual(destinationFor(`/story/${id}/edit`), { kind: "app", href: `/story/${id}/edit` });
});
