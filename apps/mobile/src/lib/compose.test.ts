/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_DRAFT, buildDraftCreate, buildDraftUpdate, buildPostEdit, buildRequest, communityAfterLoading, draftFromPost, modesFor, canBeAnonymous, postingChipLabel, draftFromServer, checkDraft, parsePart, parseTags, repostsPossible, schedulePresets,
  scheduleStart, tagSuggestions, withTagSuggestion, withThread, inThread, withAnonymous, withMode, withSensitiveAnswer, withStory, withoutQuote } from "./compose.ts";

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
  assert.equal(canBeAnonymous({ mode: "story", visibility: "public" }), false);
  // From Mutuals nothing changes until the writer picks an audience (F.30).
  const mutuals = { ...draft, visibility: "mutuals" as const };
  assert.deepEqual(withAnonymous(mutuals, true), mutuals);
  const anon = withAnonymous(mutuals, true, "public");
  assert.equal(anon.visibility, "public");
  assert.equal(anon.anonymous, true);
  assert.equal(withAnonymous({ ...draft, visibility: "followers" }, true, "ghost").visibility, "ghost");
  // Already Public or Link only: anonymous straight away, audience kept.
  assert.equal(withAnonymous({ ...draft, visibility: "ghost" }, true).visibility, "ghost");
  assert.equal(withAnonymous(draft, true).anonymous, true);
  assert.equal(buildRequest(anon).body.isAnonymous, true);
  assert.equal(checkDraft({ ...draft, anonymous: true, visibility: "followers" }).ok, false);
  assert.equal(withMode(anon, "story").anonymous, false);
  // Going anonymous takes the post out of its thread (threads show your name).
  const threaded = withThread(draft, { slug: "nights", title: "Nights", nextPart: 3 });
  const anonThread = withAnonymous(threaded, true);
  assert.equal(anonThread.anonymous, true);
  assert.equal(inThread(anonThread), false);
});

test("threads (F.39): picked by slug, or a new one by name; chapters need a story", () => {
  // Joining one of yours: its slug and next part, never by its name.
  const joined = withThread(draft, { slug: "night-shifts", title: "Night shifts", nextPart: 4 });
  assert.equal(checkDraft(joined).ok, true);
  let body = buildRequest(joined).body;
  assert.equal(body.seriesSlug, "night-shifts");
  assert.equal(body.seriesTitle, undefined);
  assert.equal(body.seriesPosition, 4);
  // A new thread: just a name; part 1.
  const fresh = withThread(draft, { slug: null, title: " Night shifts " });
  body = buildRequest(fresh).body;
  assert.equal(body.seriesSlug, undefined);
  assert.equal(body.seriesTitle, "Night shifts");
  assert.equal(body.seriesPosition, 1);
  // Not in a thread: nothing sent; picking a thread takes anonymity off.
  const none = withThread(joined, null);
  assert.equal(inThread(none), false);
  assert.equal(buildRequest(none).body.seriesSlug, undefined);
  assert.equal(withThread({ ...draft, anonymous: true }, { slug: "x", title: "X", nextPart: 2 }).anonymous, false);
  // Back to its own thread keeps its part number.
  const edited = { ...joined, threadPosition: 9 };
  assert.equal(withThread(edited, { slug: "night-shifts", title: "Night shifts", nextPart: 4 }).threadPosition, 9);
  // A chapter isn't in a thread.
  assert.equal(inThread(withMode(joined, "story")), false);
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
  assert.equal(save.body.seriesSlug, null);
  const publish = buildDraftUpdate({ ...draft, threadTitle: " Nights ", threadSlug: "nights" }, "p1", false);
  assert.equal(publish.body.isDraft, false);
  assert.equal(publish.body.seriesSlug, "nights");
  assert.equal(publish.body.seriesTitle, null);
  const freshThread = buildDraftUpdate({ ...draft, threadTitle: " Nights ", threadSlug: null }, "p1", false);
  assert.equal(freshThread.body.seriesTitle, "Nights");
  assert.equal(freshThread.body.seriesSlug, null);
});

test("drafts: a saved one comes back into the form", () => {
  const base = {
    id: "p1", title: "Ch 3", excerpt: "", storyId: "s1", storyTitle: "Salt", seriesTitle: null, communityId: "c1",
    createdAt: "", updatedAt: "", content: "<p>One</p><p>Two</p>", commentsOpen: false, reactionsOpen: true,
    isNsfw: false, isAnonymous: true, visibility: "followers" as const, contentWarning: null, seriesPosition: null, tags: ["sea"],
    allowReposts: true, quoteOf: null, isSensitive: false,
  };
  const ch = draftFromServer({ ...base, kind: "chapter" });
  assert.equal(ch.mode, "story");
  assert.equal(ch.storyId, "s1");
  assert.equal(ch.communityId, null);
  assert.equal(ch.anonymous, false);
  assert.equal(ch.commentsOpen, false);
  assert.match(ch.text, /One\n+Two/);
  assert.deepEqual(ch.tags, ["sea"]);
  // Saved in the old Thread mode: a Post with its thread picked (F.39).
  const thread = draftFromServer({ ...base, kind: "thread", storyId: null, seriesTitle: "Nights", seriesSlug: "nights", isAnonymous: false });
  assert.equal(thread.mode, "vent");
  assert.equal(thread.threadTitle, "Nights");
  assert.equal(thread.threadSlug, "nights");
  assert.equal(buildDraftUpdate(thread, "p1", false).body.seriesSlug, "nights");
  assert.equal(draftFromServer({ ...base, kind: "post", storyId: null }).anonymous, true);
});

// F.23: reposts and quotes

test("allow reposts and quotes go with a new post", () => {
  const body = buildRequest({ ...draft, allowReposts: false, quoteOf: "q1" }).body;
  assert.equal(body.allowReposts, false);
  assert.equal(body.quoteOf, "q1");
  assert.equal(buildRequest(draft).body.allowReposts, true);
  assert.equal(buildRequest(draft).body.quoteOf, undefined);
  // A draft update keeps its quote (made at creation), or takes it off; never on a chapter.
  assert.equal(buildDraftUpdate({ ...draft, quoteOf: "q1" }, "d1", false).body.quoteOf, undefined);
  assert.equal("quoteOf" in buildDraftUpdate({ ...draft, quoteOf: null }, "d1", false).body, false);
  assert.equal(buildDraftUpdate(withoutQuote({ ...draft, quoteOf: "q1" }), "d1", false).body.quoteOf, null);
  assert.equal(withMode({ ...draft, quoteOf: "q1" }, "story").quoteOf, null);
  assert.equal(repostsPossible({ ...draft, visibility: "public" }), true);
  assert.equal(repostsPossible({ ...draft, visibility: "followers" }), false);
  assert.equal(repostsPossible({ ...draft, anonymous: true }), false);
});

test("Allow reactions goes in the request, on by default", () => {
  assert.equal(buildRequest({ ...EMPTY_DRAFT, text: "hi" }).body.reactionsOpen, true);
  assert.equal(buildRequest({ ...EMPTY_DRAFT, text: "hi", reactionsOpen: false }).body.reactionsOpen, false);
});

test("Sensitive goes in every request, chapters and edits too; the 409 answer (F.33)", () => {
  assert.equal(buildRequest({ ...EMPTY_DRAFT, text: "hi" }).body.isSensitive, false);
  assert.equal(buildRequest({ ...EMPTY_DRAFT, text: "hi", isSensitive: true }).body.isSensitive, true);
  const chapter = { ...EMPTY_DRAFT, text: "hi", mode: "story" as const, storyId: "s1", isSensitive: true };
  assert.equal(buildRequest(chapter).body.isSensitive, true);
  assert.equal(buildPostEdit({ ...EMPTY_DRAFT, text: "hi", isSensitive: true }, "p1").body.isSensitive, true);
  const body = buildRequest({ ...EMPTY_DRAFT, text: "hi" }).body;
  assert.deepEqual(withSensitiveAnswer(body, "mark"), { ...body, isSensitive: true });
  assert.deepEqual(withSensitiveAnswer(body, "as-is"), { ...body, isSensitive: false, sensitiveConfirmed: true });
  assert.equal(withSensitiveAnswer(body, null), body);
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

// F.30: sharing choices kept through drafts and chapters

const savedDraft = {
  id: "p1", title: "", excerpt: "", storyId: null, storyTitle: null, seriesTitle: null, communityId: null,
  createdAt: "", updatedAt: "", content: "<p>One</p>", commentsOpen: true, reactionsOpen: true,
  isNsfw: false, isAnonymous: false, visibility: "public" as const, contentWarning: null, seriesPosition: null, tags: [],
  kind: "post" as const, allowReposts: false, quoteOf: null, isSensitive: false,
};

test("a resumed draft keeps reposts off, and sends them off when published", () => {
  const resumed = draftFromServer(savedDraft);
  assert.equal(resumed.allowReposts, false);
  assert.equal(buildDraftUpdate(resumed, "p1", false).body.allowReposts, false);
  assert.equal(draftFromServer({ ...savedDraft, allowReposts: true }).allowReposts, true);
  // An older server that doesn't say: off, never quietly back on.
  const { allowReposts: _gone, ...older } = savedDraft;
  void _gone;
  assert.equal(draftFromServer(older as typeof savedDraft).allowReposts, false);
});

test("a resumed quote draft keeps its quote, and can drop it", () => {
  const resumed = draftFromServer({ ...savedDraft, quoteOf: "q1" });
  assert.equal(resumed.quoteOf, "q1");
  assert.equal(buildDraftUpdate(resumed, "p1", false).body.quoteOf, undefined, "kept as it is");
  assert.equal(buildDraftUpdate(withoutQuote(resumed), "p1", false).body.quoteOf, null, "taken off");
  assert.equal(buildRequest(withoutQuote(resumed)).body.quoteOf, undefined, "a new post just has none");
  assert.equal(draftFromServer({ ...savedDraft, kind: "chapter", storyId: "s1", quoteOf: "q1" }).quoteOf, null);
});

test("a new chapter sends its reposts switch, new or from a draft", () => {
  const chapter = { ...draft, mode: "story" as const, storyId: "s1", allowReposts: false };
  const req = buildRequest(chapter);
  assert.equal(req.path, "/api/stories/s1/chapters");
  assert.equal(req.body.allowReposts, false);
  assert.equal(buildDraftCreate(chapter).body.allowReposts, false);
  assert.equal(buildDraftUpdate(chapter, "c1", false).body.allowReposts, false);
  const resumed = draftFromServer({ ...savedDraft, kind: "chapter", storyId: "s1", allowReposts: false });
  assert.equal(buildDraftUpdate(resumed, "c1", false).body.allowReposts, false);
});

test("editing a quote post keeps its quote", () => {
  const editing = draftFromPost({
    title: null, content: "<p>x</p>", comments_open: true, reactions_open: true, is_nsfw: false, is_anonymous: false,
    visibility: "public", content_warning: null, community_id: null, series_title: null, story_id: null,
    allow_reposts: false, quote_of: "q1", tags: [],
  });
  assert.equal(editing.quoteOf, "q1");
  assert.equal(editing.allowReposts, false);
  assert.equal(buildPostEdit(editing, "p1").body.quoteOf, undefined);
});

test("a new chapter's reposts switch starts at the previous chapter's (F.31)", () => {
  const chapter = withMode({ ...draft, allowReposts: true }, "story");
  // The story's last chapter was kept from reposts: the new one starts off.
  const kept = withStory(chapter, { id: "s1", lastChapterAllowsReposts: false });
  assert.equal(kept.storyId, "s1");
  assert.equal(kept.allowReposts, false);
  assert.equal(buildRequest(kept).body.allowReposts, false);
  // Previous chapter allowed them: on.
  assert.equal(withStory({ ...chapter, allowReposts: false }, { id: "s2", lastChapterAllowsReposts: true }).allowReposts, true);
  // The first chapter starts on.
  assert.equal(withStory({ ...chapter, allowReposts: false }, { id: "s3", lastChapterAllowsReposts: null }).allowReposts, true);
  assert.equal(withStory({ ...chapter, allowReposts: false }, { id: "s4" }).allowReposts, true);
});

test("thread part number: typed, sent, edited and pre-filled from the thread (F.34, F.39)", () => {
  assert.equal(parsePart(""), null);
  assert.equal(parsePart("3"), 3);
  assert.equal(parsePart("0"), 1);
  assert.equal(parsePart("12a"), 12);
  const thread = { ...EMPTY_DRAFT, text: "Hi", threadTitle: "Nights", threadSlug: "nights", threadPosition: 4 };
  assert.equal(buildRequest(thread).body.seriesPosition, 4);
  assert.equal(buildRequest({ ...thread, threadPosition: null }).body.seriesPosition, undefined);
  assert.equal(buildDraftUpdate(thread, "p1", false).body.seriesPosition, 4);
  assert.equal(buildDraftUpdate(withThread(thread, null), "p1", false).body.seriesPosition, null);
  assert.equal(withMode(thread, "story").threadPosition, null);
  assert.equal(draftFromServer({ ...savedDraft, kind: "thread", seriesTitle: "Nights", seriesSlug: "nights", seriesPosition: 2 }).threadPosition, 2);
  // An edit opens with its thread picked.
  const edit = draftFromPost({
    title: null, content: "<p>x</p>", comments_open: true, reactions_open: true, is_nsfw: false, is_anonymous: false,
    visibility: "public", content_warning: null, community_id: null, story_id: null, allow_reposts: true, tags: [],
    series_slug: "nights", series_title: "Nights", series_position: 3,
  });
  assert.equal(edit.mode, "vent");
  assert.deepEqual([edit.threadSlug, edit.threadTitle, edit.threadPosition], ["nights", "Nights", 3]);
});

test("tag suggestions: the part after the last comma, starts-with first, none repeated (F.34)", () => {
  const known = ["grief", "night shift", "shift work", "midnight", "Grief support"];
  assert.deepEqual(tagSuggestions("", known), []);
  assert.deepEqual(tagSuggestions("nig", known), ["night shift", "midnight"]);
  assert.deepEqual(tagSuggestions("night shift, shi", known), ["shift work"]);
  assert.deepEqual(tagSuggestions("gri", known), ["grief", "Grief support"]);
  assert.deepEqual(tagSuggestions("grief", known), ["Grief support"]);
  assert.equal(withTagSuggestion("nig", "night shift"), "night shift, ");
  assert.equal(withTagSuggestion("grief, nig", "night shift"), "grief, night shift, ");
  assert.deepEqual(parseTags(withTagSuggestion("grief, nig", "night shift")), ["grief", "night shift"]);
});

test("a saved draft or post keeps its kind: a chapter stays one, others can't become one (F.35)", () => {
  assert.deepEqual(modesFor({ saved: true, mode: "story" }), ["story"]);
  assert.deepEqual(modesFor({ saved: true, mode: "vent" }), ["vent"]);
  assert.deepEqual(modesFor({ saved: false, mode: "vent" }), ["vent", "story"], "Post / Story: no Thread mode (F.39)");
  // A chapter's update never names another story (the server keeps its own).
  const chapter = draftFromServer({ ...savedDraft, kind: "chapter", storyId: "s1" });
  const { path, body } = buildDraftUpdate(chapter, "c1", false);
  assert.equal(path, "/api/posts/c1");
  assert.equal("storyId" in body, false);
});

test("a saved draft keeps its community, whatever the list says; a new post drops one you can't use (F.35)", () => {
  const inK = { communityId: "k1" };
  for (const loaded of [null, [], ["k2"], ["k1"]]) {
    assert.equal(communityAfterLoading(inK, { saved: true, loaded }), "k1");
  }
  assert.equal(communityAfterLoading(inK, { saved: false, loaded: ["k2"] }), null);
  assert.equal(communityAfterLoading(inK, { saved: false, loaded: ["k1"] }), "k1");
  // The list couldn't be read: nothing changes.
  assert.equal(communityAfterLoading(inK, { saved: false, loaded: null }), "k1");
});

test("edits and drafts send the version they started from; new posts don't (F.35)", () => {
  const resumed = draftFromServer({ ...savedDraft, revision: 7 });
  assert.equal(buildDraftUpdate(resumed, "p1", true).body.revision, 7);
  assert.equal(buildDraftUpdate(resumed, "p1", false).body.revision, 7);
  assert.equal("revision" in buildRequest(resumed).body, false);
  assert.equal("revision" in buildDraftCreate(resumed).body, false);
  const post = draftFromPost({
    title: null, content: "<p>x</p>", comments_open: true, reactions_open: true, is_nsfw: false, is_anonymous: false,
    visibility: "public", content_warning: null, community_id: null, series_title: null, story_id: null, allow_reposts: true,
    tags: [], revision: 3,
  });
  assert.equal(buildPostEdit(post, "p1").body.revision, 3);
});

test("the composer chip: name and audience in one (F.38)", () => {
  assert.equal(postingChipLabel({ username: "madstone", displayName: "MadStone", anonymous: false, visibility: "public" }), "MadStone · Public");
  assert.equal(postingChipLabel({ username: "madstone", displayName: "  ", anonymous: false, visibility: "followers" }), "@madstone · Followers");
  assert.equal(postingChipLabel({ username: "madstone", displayName: "MadStone", anonymous: true, visibility: "ghost" }), "Anonymous · Link only");
  assert.equal(postingChipLabel({ username: "madstone", anonymous: false, visibility: null }), "@madstone · Public");
});

test("the schedule sheet starts from the post's own time, however far off (G.2)", () => {
  const now = new Date(2026, 11, 24, 12, 0);
  assert.deepEqual(scheduleStart(null, now), { dayOffset: 1, time: "09:00", days: [0, 1, 2, 3, 4, 5, 6] });
  assert.deepEqual(scheduleStart(new Date(2026, 11, 24, 21, 5), now), { dayOffset: 0, time: "21:05", days: [0, 1, 2, 3, 4, 5, 6] });
  const far = scheduleStart(new Date(2027, 0, 14, 8, 30), now);
  assert.equal(far.dayOffset, 21);
  assert.deepEqual(far.days.slice(-2), [6, 21]);
  // One that's already due starts afresh.
  assert.equal(scheduleStart(new Date(2026, 11, 24, 11, 0), now).dayOffset, 1);
});
