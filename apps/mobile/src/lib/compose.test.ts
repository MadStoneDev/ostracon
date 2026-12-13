/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_DRAFT, buildDraftCreate, buildDraftUpdate, buildPostEdit, buildRequest, draftFromPost, canBeAnonymous, draftFromServer, checkDraft, parseTags, repostsPossible, schedulePresets, withAnonymous, withMode } from "./compose.ts";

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

test("drafts: saved new as a draft, never scheduled", () => {
  const r = buildDraftCreate({ ...draft, scheduledFor: "2027-01-01T00:00:00Z", tags: ["night"] });
  assert.equal(r.path, "/api/posts");
  assert.equal(r.body.isDraft, true);
  assert.equal(r.body.scheduledFor, undefined);
  assert.deepEqual(r.body.customTags, ["night"]);
  const chapter = buildDraftCreate({ ...draft, mode: "story", storyId: "s1" });
  assert.equal(chapter.path, "/api/stories/s1/chapters");
  assert.equal(chapter.body.isDraft, true);
});

test("drafts: continuing one PATCHes it, clearing what was cleared", () => {
  const save = buildDraftUpdate({ ...draft, title: "", communityId: null }, "p1", true);
  assert.equal(save.path, "/api/posts/p1");
  assert.equal(save.body.isDraft, true);
  assert.equal(save.body.title, "");
  assert.equal(save.body.communityId, null);
  assert.equal(save.body.seriesTitle, null);
  assert.equal(save.body.isAnonymous, false);
  assert.deepEqual(save.body.customTags, [], "no tags left: the draft's are cleared");
  const retagged = buildDraftUpdate({ ...draft, tags: ["grief", "night shift"] }, "p1", true);
  assert.deepEqual(retagged.body.customTags, ["grief", "night shift"], "the tags replace the draft's");
  const publish = buildDraftUpdate({ ...draft, mode: "thread", threadTitle: " Nights " }, "p1", false);
  assert.equal(publish.body.isDraft, false);
  assert.equal(publish.body.seriesTitle, "Nights");
});

test("drafts: a saved one comes back into the form", () => {
  const base = {
    id: "p1", title: "Ch 3", excerpt: "", storyId: "s1", storyTitle: "Salt", seriesTitle: null, communityId: "c1",
    createdAt: "", updatedAt: "", content: "<p>One</p><p>Two</p>", commentsOpen: false, reactionsOpen: true,
    isNsfw: false, isAnonymous: true, visibility: "followers" as const, contentWarning: null, seriesPosition: null, tags: ["sea"],
  };
  const ch = draftFromServer({ ...base, kind: "chapter" });
  assert.equal(ch.mode, "story");
  assert.equal(ch.storyId, "s1");
  assert.equal(ch.communityId, null);
  assert.equal(ch.anonymous, false);
  assert.equal(ch.commentsOpen, false);
  assert.match(ch.text, /One\n+Two/);
  assert.deepEqual(ch.tags, ["sea"]);
  const thread = draftFromServer({ ...base, kind: "thread", storyId: null, seriesTitle: "Nights" });
  assert.equal(thread.mode, "thread");
  assert.equal(thread.threadTitle, "Nights");
  assert.equal(draftFromServer({ ...base, kind: "post", storyId: null }).anonymous, true);
});

// F.23: reposts and quotes

test("allow reposts and quotes go with a new post", () => {
  const body = buildRequest({ ...draft, allowReposts: false, quoteOf: "q1" }).body;
  assert.equal(body.allowReposts, false);
  assert.equal(body.quoteOf, "q1");
  assert.equal(buildRequest(draft).body.allowReposts, true);
  assert.equal(buildRequest(draft).body.quoteOf, undefined);
  // Not on a draft update (a quote is made at creation), nor on a chapter.
  assert.equal(buildDraftUpdate({ ...draft, quoteOf: "q1" }, "d1", false).body.quoteOf, undefined);
  assert.equal(withMode({ ...draft, quoteOf: "q1" }, "story").quoteOf, null);
  assert.equal(repostsPossible({ ...draft, visibility: "public" }), true);
  assert.equal(repostsPossible({ ...draft, visibility: "followers" }), false);
  assert.equal(repostsPossible({ ...draft, anonymous: true }), false);
});

test("Allow reactions goes in the request, on by default", () => {
  assert.equal(buildRequest({ ...EMPTY_DRAFT, text: "hi" }).body.reactionsOpen, true);
  assert.equal(buildRequest({ ...EMPTY_DRAFT, text: "hi", reactionsOpen: false }).body.reactionsOpen, false);
});

test("a published post comes back to Write to edit, and saves in place", () => {
  const d = draftFromPost({
    title: null, content: "<p>Hi</p>", comments_open: true, reactions_open: false, is_nsfw: false, is_anonymous: true,
    visibility: "public", content_warning: null, community_id: null, series_title: null, story_id: null, allow_reposts: false, tags: ["sea"],
  });
  assert.equal(d.mode, "vent");
  assert.equal(d.text, "Hi");
  assert.equal(d.anonymous, true);
  assert.equal(d.reactionsOpen, false);
  assert.equal(d.allowReposts, false);
  const r = buildPostEdit(d, "abc");
  assert.equal(r.path, "/api/posts/abc");
  assert.equal(r.body.isDraft, false);
  assert.equal(r.body.reactionsOpen, false);
  assert.equal("scheduledFor" in r.body, false);
  assert.equal("quoteOf" in r.body, false);
});

test("formatting is posted as the web editor's HTML, and comes back for editing (F.27)", () => {
  const { body } = buildRequest({ ...EMPTY_DRAFT, text: "a **bold** and ~~gone~~ ||secret||" });
  assert.equal(body.content, '<p>a <strong class="font-bold">bold</strong> and <s>gone</s> ||secret||</p>');
  const back = draftFromPost({
    title: null, content: String(body.content), comments_open: true, reactions_open: true, is_nsfw: false, is_anonymous: false,
    visibility: "public", content_warning: null, community_id: null, series_title: null, story_id: null, allow_reposts: true, tags: [],
  });
  assert.equal(back.text, "a **bold** and ~~gone~~ ||secret||");
});
