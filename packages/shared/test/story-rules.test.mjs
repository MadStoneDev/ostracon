// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  clampPosition,
  findChapter,
  moveItem,
  normaliseStoryFields,
  postTypeFor,
  readerChapters,
  resumeTarget,
} from "../src/story-rules.ts";

test("story fields: trimmed, defaults, limits", () => {
  const ok = normaliseStoryFields({ title: "  The   Lighthouse ", blurb: "  ", contentWarning: " grief " });
  assert.deepEqual(ok, {
    ok: true,
    value: {
      title: "The Lighthouse",
      blurb: null,
      status: "ongoing",
      isNsfw: false,
      contentWarning: "grief",
      communityId: null,
      coverUrl: null,
      coverAlt: null,
    },
  });
  assert.equal(normaliseStoryFields({ title: "  " }).ok, false);
  assert.equal(normaliseStoryFields({ title: "x".repeat(201) }).ok, false);
  assert.equal(normaliseStoryFields({ title: "T", blurb: "x".repeat(300) }).ok, true);
  assert.match(normaliseStoryFields({ title: "T", blurb: "x".repeat(301) }).error, /300/);
  // Characters, not UTF-16 units.
  assert.equal(normaliseStoryFields({ title: "T", blurb: "🌊".repeat(300) }).ok, true);
  assert.equal(normaliseStoryFields({ title: "T", status: "abandoned" }).ok, false);
  assert.equal(normaliseStoryFields({ title: "T", status: "hiatus" }).value.status, "hiatus");
  assert.equal(normaliseStoryFields({ title: "T", contentWarning: "x".repeat(61) }).ok, false);
  assert.equal(normaliseStoryFields({ title: "T", communityId: "nope" }).ok, false);
  assert.equal(normaliseStoryFields({ title: "T", isNsfw: "yes" }).ok, false);
});

test("post type follows the Write mode", () => {
  assert.equal(postTypeFor({}), "vent");
  assert.equal(postTypeFor({ seriesTitle: "  " }), "vent");
  assert.equal(postTypeFor({ seriesTitle: "Night shifts" }), "thread");
  assert.equal(postTypeFor({ storyId: "s", seriesTitle: "x" }), "story");
});

const chapters = [
  { id: "c", chapter_position: 3, published_at: "2026-12-01T00:00:00Z" },
  { id: "a", chapter_position: 1, published_at: "2026-11-01T00:00:00Z" },
  { id: "d", chapter_position: 2, is_draft: true, published_at: null },
  { id: "s", chapter_position: 4, is_draft: true, scheduled_for: "2026-12-09T00:00:00Z", published_at: null },
  { id: "b", chapter_position: 5, published_at: null },
];

test("reader chapters: live only, in order, numbered", () => {
  const list = readerChapters(chapters);
  assert.deepEqual(list.map((c) => [c.id, c.number]), [["a", 1], ["c", 2], ["b", 3]]);
  assert.equal(findChapter(list, "2").id, "c");
  assert.equal(findChapter(list, "b").number, 3);
  assert.equal(findChapter(list, "9"), null);
  assert.equal(findChapter(list, "d"), null);
});

test("resume: mid-chapter, next after finishing, else first unread", () => {
  const list = readerChapters(chapters);
  assert.equal(resumeTarget([], null, new Set()), null);
  const fresh = resumeTarget(list, null, new Set());
  assert.equal(fresh.chapter.id, "a");
  assert.equal(fresh.started, false);
  const mid = resumeTarget(list, { fragment_id: "c", position: 0.4 }, new Set(["a"]));
  assert.deepEqual([mid.chapter.id, mid.position, mid.started], ["c", 0.4, true]);
  const done = resumeTarget(list, { fragment_id: "c", position: 0.95 }, new Set(["a", "c"]));
  assert.deepEqual([done.chapter.id, done.position], ["b", 0]);
  const gone = resumeTarget(list, { fragment_id: "deleted", position: 0.5 }, new Set(["a"]));
  assert.equal(gone.chapter.id, "c");
  const last = resumeTarget(list, { fragment_id: "b", position: 1 }, new Set(["a", "b", "c"]));
  assert.equal(last.chapter.id, "a");
});

test("positions are clamped to 0..1", () => {
  assert.equal(clampPosition(-1), 0);
  assert.equal(clampPosition(2), 1);
  assert.equal(clampPosition("0.4567"), 0.457);
  assert.equal(clampPosition(NaN), 0);
  assert.equal(clampPosition(undefined), 0);
});

test("moving a chapter", () => {
  assert.deepEqual(moveItem([1, 2, 3, 4], 0, 2), [2, 3, 1, 4]);
  assert.deepEqual(moveItem([1, 2, 3, 4], 3, 0), [4, 1, 2, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 2, 9), [1, 2, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 1, 9), [1, 3, 2]);
  assert.deepEqual(moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
});

test("story fields: cover alt text, only with a cover", () => {
  const cover = "https://cdn.test/story-covers/u/x.jpg";
  assert.equal(normaliseStoryFields({ title: "T", coverUrl: cover, coverAlt: "  A lighthouse   at dusk " }).value.coverAlt, "A lighthouse at dusk");
  assert.equal(normaliseStoryFields({ title: "T", coverAlt: "No cover" }).value.coverAlt, null);
  assert.equal(normaliseStoryFields({ title: "T", coverUrl: cover, coverAlt: "x".repeat(1001) }).ok, false);
  assert.equal(normaliseStoryFields({ title: "T", coverUrl: cover, coverAlt: 5 }).ok, false);
});

test("contents and reader wording", async () => {
  const { resumeLabel, chapterTitle, storyStatsLabel, chapterCommentsLabel, chapterEndLabel } = await import(
    "../src/story-rules.ts"
  );
  assert.equal(resumeLabel(null), null);
  assert.equal(resumeLabel({ number: 1, started: false }), "Start reading");
  assert.equal(resumeLabel({ number: 4, started: true }), "Continue · Chapter 4");
  assert.equal(chapterTitle("  The keeper ", 2), "The keeper");
  assert.equal(chapterTitle(null, 2), "Chapter 2");
  assert.equal(chapterTitle("", null), "Untitled chapter");
  // Under 5 is never shown (G.2), 0 included; the API sends null.
  assert.equal(storyStatsLabel(1, 1, 4), "1 chapter · Fewer than 5 reads · Fewer than 5 followers");
  assert.equal(storyStatsLabel(2, null, null), "2 chapters · Fewer than 5 reads · Fewer than 5 followers");
  assert.equal(storyStatsLabel(2, 5, 5), "2 chapters · 5 reads · 5 followers");
  assert.equal(storyStatsLabel(9, 1284, 214), "9 chapters · 1.3k reads · 214 followers");
  assert.equal(storyStatsLabel(0, 2000, 0), "0 chapters · 2k reads · Fewer than 5 followers");
  assert.equal(chapterCommentsLabel(false, 9), "Comments off");
  assert.equal(chapterCommentsLabel(true, 0), "Comment");
  assert.equal(chapterCommentsLabel(true, 1), "1 comment");
  assert.equal(chapterCommentsLabel(true, 9), "9 comments");
  assert.equal(chapterEndLabel("complete"), "The end · Back to contents");
  assert.equal(chapterEndLabel("ongoing"), "You're up to date · Contents");
});

test("chapter row meta", async () => {
  const { chapterRowMeta } = await import("../src/story-rules.ts");
  const base = { live: true, isRemoved: false, isDraft: false, publishedAt: "2026-12-12T03:00:00Z", readTime: "9 min read" };
  assert.match(chapterRowMeta(base), /^1[23] Dec 2026 · 9 min read$/);
  assert.equal(chapterRowMeta({ ...base, publishedAt: null, readTime: null }), "");
  assert.equal(chapterRowMeta({ ...base, live: false, isRemoved: true }), "Removed");
  assert.equal(chapterRowMeta({ ...base, isArchived: true }), "Archived · community deleted");
  assert.equal(chapterRowMeta({ ...base, live: false, isArchived: true, isRemoved: true }), "Removed");
  assert.equal(chapterRowMeta({ ...base, live: false, isDraft: true }), "Draft · only you can see it");
  assert.match(chapterRowMeta({ ...base, live: false }), /^Scheduled · 1[23] Dec 2026$/);
});

test("the author's chapter states and the delete wording (F.27)", async () => {
  const { managedChapterState, deleteStoryConfirm } = await import("../src/story-rules.ts");
  assert.equal(managedChapterState({ isRemoved: true, isDraft: true }), "Removed by moderators");
  assert.equal(managedChapterState({ isRemoved: false, isDraft: true }), "Draft");
  assert.match(managedChapterState({ isRemoved: false, isDraft: false, scheduledFor: "2026-12-20T09:00:00Z" }), /^Scheduled for /);
  assert.equal(managedChapterState({ isRemoved: false, isDraft: false }), "Published");
  assert.equal(managedChapterState({ isRemoved: false, isDraft: false, isArchived: true }), "Archived · community deleted");
  assert.match(deleteStoryConfirm("Tides", 1).body, /all 1 of its chapter \(/);
  assert.match(deleteStoryConfirm("Tides", 3).body, /"Tides" and all 3 of its chapters/);
});
