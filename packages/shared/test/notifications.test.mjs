// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  notificationIconName,
  notificationsEmptyTitle,
  actorsLine,
  excerpt,
  groupNotifications,
  notificationAction,
  notificationHref,
  notificationMatches,
  notificationTime,
  systemNotificationText,
} from "../src/notifications.ts";

let seq = 0;
const n = (over = {}) => ({
  id: `n${++seq}`,
  type: "reaction",
  actor_id: `a${seq}`,
  actorName: `@a${seq}`,
  fragment_id: "p1",
  comment_id: null,
  reaction_key: "vent.heard",
  read: true,
  created_at: new Date(Date.UTC(2026, 11, 8, 12, 0) - seq * 60_000).toISOString(),
  ...over,
});

test("repeated reactions to one post group: 'Nora and 11 others'", () => {
  const items = Array.from({ length: 12 }, (_, i) =>
    n({ actorName: i === 0 ? "Nora" : `@p${i}`, read: i !== 5 }),
  );
  const groups = groupNotifications(items);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].ids.length, 12);
  assert.equal(groups[0].unread, true);
  assert.equal(actorsLine(groups[0].actors.map((a) => a.name)), "Nora and 11 others");
  assert.equal(`${actorsLine(["Nora"])} ${notificationAction("reaction")}`, "Nora reacted to your post");
});

test("reactions group by post, whichever reaction: one row, up to three emoji, most used first (F.34)", () => {
  const items = [
    n({ actorName: "Priya", reaction_key: "hug" }),
    n({ reaction_key: "heart" }),
    n({ reaction_key: "heart" }),
    n({ reaction_key: "laugh" }),
    n({ reaction_key: "fire" }),
  ];
  const groups = groupNotifications(items);
  assert.equal(groups.length, 1);
  assert.equal(`${actorsLine(groups[0].actors.map((a) => a.name))} ${notificationAction("reaction")}`, "Priya and 4 others reacted to your post");
  // heart twice, then the ties newest first.
  assert.deepEqual(groups[0].reactions, ["heart", "hug", "laugh"]);
  // Someone who changed their reaction counts once, with their newest.
  const changed = groupNotifications([n({ actor_id: "x", reaction_key: "fire" }), n({ actor_id: "x", reaction_key: "hug" })]);
  assert.deepEqual(changed[0].reactions, ["fire"]);
  // Not reactions: none.
  assert.deepEqual(groupNotifications([n({ type: "follow", fragment_id: null })])[0].reactions, []);
});

test("different posts and kinds stay apart; order is newest first", () => {
  const items = [
    n({ reaction_key: "vent.hug" }),
    n({ fragment_id: "p2" }),
    n({ type: "comment", comment_id: "c1" }),
    n({ type: "comment", comment_id: "c2" }),
  ];
  const groups = groupNotifications(items);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.map((g) => g.id), items.map((i) => i.id));
});

test("the same person twice counts once", () => {
  const items = [n({ actor_id: "x", actorName: "Nora" }), n({ actor_id: "x", actorName: "Nora" }), n({ actorName: "Juno" })];
  const g = groupNotifications(items)[0];
  assert.equal(actorsLine(g.actors.map((a) => a.name)), "Nora and Juno");
});

test("filters: replies & mentions; stories", () => {
  assert.equal(notificationMatches(n({ type: "reply" }), "mentions"), true);
  assert.equal(notificationMatches(n({ type: "mention" }), "mentions"), true);
  assert.equal(notificationMatches(n({ type: "comment" }), "mentions"), true);
  assert.equal(notificationMatches(n({ type: "follow" }), "mentions"), false);
  assert.equal(notificationMatches(n({ post: { postType: "story", storyId: "s", excerpt: null } }), "stories"), true);
  assert.equal(notificationMatches(n({ post: { postType: "thread", storyId: null, excerpt: null } }), "stories"), true);
  assert.equal(notificationMatches(n({ post: { postType: "vent", storyId: null, excerpt: null } }), "stories"), false);
  assert.equal(notificationMatches(n({ type: "follow" }), "all"), true);
});

test("each kind links to its target", () => {
  assert.equal(notificationHref(n({ type: "follow", actor: { username: "ivy", avatar_url: null } })), "/profile/ivy");
  assert.equal(notificationHref(n({ type: "message", conversation_id: "c9", fragment_id: null })), "/messages/c9");
  assert.equal(notificationHref(n({ type: "reply", comment_id: "c1" })), "/post/p1#comment-c1");
  assert.equal(notificationHref(n()), "/post/p1");
  assert.equal(notificationHref(n({ type: "community_join_approved", fragment_id: null })), "/connect");
});

test("a scheduled quote post that wasn't published: the site's line, linking to the draft (F.31)", () => {
  const unpublished = n({ type: "scheduled_unpublished", actor_id: null, fragment_id: "p7" });
  assert.equal(
    systemNotificationText(unpublished.type),
    "Your scheduled post wasn't published because the post it quotes is no longer available",
  );
  assert.equal(notificationHref(unpublished), "/post/p7/edit");
  assert.equal(notificationHref({ ...unpublished, fragment_id: null }), "/notifications");
  assert.equal(notificationIconName("scheduled_unpublished"), "quote");
  assert.equal(notificationAction("scheduled_unpublished"), "");
});

test("short times and excerpts", () => {
  const now = new Date(2026, 11, 8, 15, 0);
  assert.equal(notificationTime(new Date(2026, 11, 8, 14, 48).toISOString(), now), "12m");
  assert.equal(notificationTime(new Date(2026, 11, 8, 14, 0).toISOString(), now), "1h");
  assert.equal(notificationTime(new Date(2026, 11, 7, 14, 0).toISOString(), now), "Yesterday");
  assert.equal(excerpt("Some days the kindest thing you can do is nothing at all, honestly", 30), "Some days the kindest thing…");
  assert.equal(excerpt("  short  "), "short");
  assert.equal(excerpt(""), null);
});

test("notification icons and empty headings", () => {
  assert.equal(notificationIconName("reply"), "message");
  assert.equal(notificationIconName("mention"), "at");
  assert.equal(notificationIconName("message"), "mail");
  assert.equal(notificationIconName("age_warning"), "shield-check");
  assert.equal(notificationIconName("reaction"), "heart");
  assert.equal(notificationsEmptyTitle("all"), "Nothing yet");
  assert.equal(notificationsEmptyTitle("mentions"), "No replies or mentions yet");
  assert.equal(notificationsEmptyTitle("stories"), "Nothing about stories yet");
});

test("a scheduled post its community no longer takes: what happened, and the draft (F.35)", async () => {
  const n = await import("../src/notifications.ts");
  assert.equal(
    n.systemNotificationText("scheduled_unpublished_community"),
    "Your scheduled post wasn't published because you can't post in its community any more",
  );
  assert.equal(n.notificationHref({ type: "scheduled_unpublished_community", fragment_id: "p1" }), "/post/p1/edit");
});
