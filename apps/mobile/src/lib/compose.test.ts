/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_DRAFT, buildRequest, canBeAnonymous, checkDraft, parseTags, schedulePresets, withAnonymous, withMode } from "./compose.ts";

const draft = { ...EMPTY_DRAFT, text: "Not angry. Just noting it here." };

test("an empty post can't be sent", () => {
  assert.equal(checkDraft(EMPTY_DRAFT).ok, false);
  assert.equal(checkDraft({ ...EMPTY_DRAFT, text: "   " }).ok, false);
  assert.equal(checkDraft(draft).ok, true);
});

test("a vent goes to /api/posts as escaped HTML", () => {
  const { path, body } = buildRequest({ ...draft, contentWarning: "  grief  ", isNsfw: false, commentsOpen: false });
  assert.equal(path, "/api/posts");
  assert.equal(body.content, "<p>Not angry. Just noting it here.</p>");
  assert.equal(body.contentWarning, "grief");
  assert.equal(body.commentsOpen, false);
  assert.equal(body.isAnonymous, undefined);
});

test("anonymous is only for vents, public or link-only", () => {
  assert.equal(canBeAnonymous({ mode: "vent", visibility: "public" }), true);
  assert.equal(canBeAnonymous({ mode: "vent", visibility: "followers" }), false);
  assert.equal(canBeAnonymous({ mode: "thread", visibility: "public" }), false);
  const anon = withAnonymous({ ...draft, visibility: "mutuals" }, true);
  assert.equal(anon.visibility, "public");
  assert.equal(buildRequest(anon).body.isAnonymous, true);
  assert.equal(checkDraft({ ...draft, anonymous: true, visibility: "followers" }).ok, false);
  assert.equal(withMode(anon, "thread").anonymous, false);
});

test("threads need a name; chapters need a story and go to the story", () => {
  const thread = withMode(draft, "thread");
  assert.equal(checkDraft(thread).ok, false);
  const named = { ...thread, threadTitle: " Night shifts " };
  assert.equal(checkDraft(named).ok, true);
  assert.equal(buildRequest(named).body.seriesTitle, "Night shifts");
  const chapter = withMode(draft, "story");
  assert.equal(checkDraft(chapter).ok, false);
  const req = buildRequest({ ...chapter, storyId: "s1", isNsfw: true, contentWarning: "x", title: "Ch 1" });
  assert.equal(req.path, "/api/stories/s1/chapters");
  assert.equal(req.body.isNsfw, undefined);
  assert.equal(req.body.contentWarning, undefined);
  assert.equal(req.body.title, "Ch 1");
});

test("content warnings over 60 characters are refused", () => {
  assert.equal(checkDraft({ ...draft, contentWarning: "x".repeat(61) }).ok, false);
});

test("explicit tags are refused; tags are cleaned", () => {
  assert.deepEqual(parseTags(" grief, #night shift ,Grief,, "), ["grief", "night shift"]);
  assert.equal(checkDraft({ ...draft, tags: ["kink"] }).ok, false);
  assert.equal(checkDraft({ ...draft, tags: ["grief"] }).ok, true);
  assert.deepEqual(buildRequest({ ...draft, tags: ["grief"] }).body.customTags, ["grief"]);
});

test("scheduling needs a future time", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  assert.equal(checkDraft({ ...draft, scheduledFor: "2026-12-08T09:00:00Z" }, now).ok, false);
  assert.equal(checkDraft({ ...draft, scheduledFor: "2026-12-08T12:00:00Z" }, now).ok, true);
  for (const p of schedulePresets(now)) assert.ok(p.at.getTime() > now.getTime());
});
