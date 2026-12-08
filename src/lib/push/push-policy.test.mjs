// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { addressPush, clip, isMuteActive, summarisePushes, switchPath, wantsPush } from "./push-policy.ts";

const item = (category, extra = {}) => ({
  category,
  title: "t",
  body: "b",
  url: "/x",
  tag: null,
  priority: category === "priority_report",
  ...extra,
});

test("settings: each category obeys its switch; missing switches are on", () => {
  const settings = {
    push_notifications: { messages: false, replies: true, follows: false },
  };
  assert.equal(wantsPush(settings, "message"), false);
  assert.equal(wantsPush(settings, "message_request"), false, "requests follow messages");
  assert.equal(wantsPush(settings, "reply"), true);
  assert.equal(wantsPush(settings, "follow"), false);
  assert.equal(wantsPush(settings, "chapter"), true, "stories not set yet: on");
  assert.equal(wantsPush(settings, "priority_report"), true);
  assert.equal(wantsPush({ push_notifications: { stories: false } }, "chapter"), false);
  assert.equal(wantsPush(settings, "reaction"), true, "reactions not set: on");
  assert.equal(wantsPush({ push_notifications: { reactions: false } }, "reaction"), false);
  assert.equal(wantsPush({ push_notifications: { priority_reports: false } }, "priority_report"), false);
  assert.equal(wantsPush(null, "message"), true);
  assert.equal(wantsPush({}, "message"), true);
});

test("mutes: NULL is for ever; a past date has ended", () => {
  const now = new Date("2026-12-08T00:00:00Z");
  assert.equal(isMuteActive(null, now), true);
  assert.equal(isMuteActive("2026-12-09T00:00:00Z", now), true);
  assert.equal(isMuteActive("2026-12-07T00:00:00Z", now), false);
});

test("a single push is sent as is", () => {
  assert.deepEqual(
    summarisePushes([item("reply", { title: "@a replied", body: "Post", url: "/post/1", tag: "post:1" })]),
    { title: "@a replied", body: "Post", url: "/post/1", tag: "post:1" },
  );
  assert.equal(summarisePushes([]), null);
  assert.equal(summarisePushes([item("follow")]).tag, "follow", "falls back to category");
});

test("a burst in one conversation becomes one push with a count", () => {
  const burst = Array.from({ length: 10 }, () =>
    item("message", { title: "@ben", body: "New message", url: "/messages/c1", tag: "conv:c1" }),
  );
  assert.deepEqual(summarisePushes(burst), {
    title: "@ben",
    body: "New message (10 new)",
    url: "/messages/c1",
    tag: "conv:c1",
  });
});

test("a mixed burst becomes a summary", () => {
  const out = summarisePushes([
    item("message", { tag: "conv:1" }),
    item("message", { tag: "conv:2" }),
    item("follow", { tag: "follows" }),
    item("chapter", { tag: "series:a" }),
    item("message_request", { tag: "conv:3" }),
  ]);
  assert.equal(out.title, "Ostracon");
  assert.equal(out.body, "2 new messages, 1 message request, 1 new follower, 1 new chapter");
  assert.equal(out.url, "/notifications");
  assert.equal(out.tag, "summary");

  const dms = summarisePushes([
    item("message", { tag: "conv:1" }),
    item("message_request", { tag: "conv:2" }),
  ]);
  assert.equal(dms.url, "/messages");
});

test("a top-priority report leads any batch", () => {
  const out = summarisePushes([
    item("message", { tag: "conv:1" }),
    item("priority_report", { title: "Self-harm language in a post", body: "Top priority.", url: "/admin/reports", tag: "priority" }),
    item("follow"),
  ]);
  assert.equal(out.title, "Self-harm language in a post");
  assert.equal(out.body, "Top priority. (+2 more)");
  assert.equal(out.url, "/admin/reports");
});

test("clip keeps text short and on one line", () => {
  assert.equal(clip("a\n  b"), "a b");
  assert.equal(clip("x".repeat(10), 5), "xxxx…");
});

test("shared device: the title starts with the account, and a tap can switch to it", () => {
  const payload = { title: "Nora replied to you", body: "b", url: "/post/1", tag: "reply" };
  const account = { id: "u1", username: "quietharbour" };
  assert.deepEqual(addressPush(payload, account, false), payload);
  const shared = addressPush(payload, account, true);
  assert.equal(shared.title, "@quietharbour · Nora replied to you");
  assert.equal(shared.account, "u1");
  assert.equal(shared.tag, "u1:reply");
  assert.equal(shared.url, "/post/1");
  // A summary push is just the account.
  assert.equal(addressPush({ ...payload, title: "Ostracon" }, account, true).title, "@quietharbour");
  // No username yet: the title is left alone, but the tap still switches.
  const fresh = addressPush(payload, { id: "u2", username: null }, true);
  assert.equal(fresh.title, "Nora replied to you");
  assert.equal(fresh.account, "u2");
});

test("switchPath encodes the account and the destination", () => {
  assert.equal(switchPath("u1", "/post/1?x=2"), "/switch?to=u1&next=%2Fpost%2F1%3Fx%3D2");
});
