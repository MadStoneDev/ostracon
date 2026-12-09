/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PROGRESS_INTERVAL_MS,
  chapterLabel,
  minutesLabel,
  neighbours,
  offsetFor,
  readableChapters,
  resumeLabel,
  scrollPosition,
  shouldSendProgress,
} from "./reading.ts";
import { READER_TEXT_PX, nextReaderTextSize, parseReaderTextSize } from "@ostracon/shared/reader-text-size";

test("scroll position runs 0 to 1 and round-trips to an offset", () => {
  assert.equal(scrollPosition(0, 2000, 800), 0);
  assert.equal(scrollPosition(600, 2000, 800), 0.5);
  assert.equal(scrollPosition(5000, 2000, 800), 1);
  assert.equal(scrollPosition(-40, 2000, 800), 0);
  assert.equal(scrollPosition(0, 500, 800), 1, "a chapter that fits is read");
  assert.equal(scrollPosition(0, 0, 800), 0);
  assert.equal(offsetFor(0.5, 2000, 800), 600);
  assert.equal(offsetFor(2, 2000, 800), 1200);
});

test("progress is saved every few seconds, only when it moved", () => {
  const fresh = { lastSentAt: 0, lastSent: null };
  assert.equal(shouldSendProgress(fresh, 0, 0), true);
  const s = { lastSentAt: 10_000, lastSent: 0.2 };
  assert.equal(shouldSendProgress(s, 0.3, 10_000 + PROGRESS_INTERVAL_MS - 1), false);
  assert.equal(shouldSendProgress(s, 0.3, 10_000 + PROGRESS_INTERVAL_MS), true);
  assert.equal(shouldSendProgress(s, 0.205, 99_999), false, "barely moved");
  assert.equal(shouldSendProgress(s, 0.3, 10_001, true), true, "forced on background");
  assert.equal(shouldSendProgress(s, 0.2, 10_001, true), false, "forced but unchanged");
  assert.equal(shouldSendProgress({ lastSentAt: 10_000, lastSent: 0.85 }, 0.95, 10_001), true, "crossing into read");
  // At most one save per interval: 60 a minute is never reached.
  assert.ok(60_000 / PROGRESS_INTERVAL_MS <= 60);
});

const ch = (id: string, number: number | null, extra: Partial<{ isDraft: boolean; isRemoved: boolean; title: string | null }> = {}) => ({
  id,
  number,
  isDraft: false,
  isRemoved: false,
  title: null,
  ...extra,
});

test("readers move between live chapters only", () => {
  const list = [ch("a", 1), ch("d", null, { isDraft: true }), ch("b", 2), ch("r", null, { isRemoved: true }), ch("c", 3)];
  assert.deepEqual(readableChapters(list).map((c) => c.id), ["a", "b", "c"]);
  const n = neighbours(list, "b");
  assert.equal(n.prev?.id, "a");
  assert.equal(n.next?.id, "c");
  assert.equal(n.total, 3);
  assert.equal(neighbours(list, "a").prev, null);
  assert.equal(neighbours(list, "c").next, null);
  assert.equal(neighbours(list, "d").index, -1);
});

test("chapter labels, reading time and resume", () => {
  assert.equal(chapterLabel(ch("a", 2, { title: "The keeper" })), "Chapter 2 · The keeper");
  assert.equal(chapterLabel(ch("a", 1)), "Chapter 1");
  assert.equal(chapterLabel(ch("d", null, { isDraft: true, title: "Next" })), "Draft · Next");
  assert.equal(chapterLabel({ ...ch("s", null), publishedAt: "2999-01-01T00:00:00Z" }), "Scheduled");
  assert.equal(minutesLabel(8), "8 min read");
  assert.equal(minutesLabel(0), "1 min read");
  assert.equal(minutesLabel(null), null);
  assert.equal(resumeLabel({ number: 2, started: true }), "Continue reading · Chapter 2");
  assert.equal(resumeLabel({ number: 1, started: false }), "Start reading");
  assert.equal(resumeLabel(null), null);
});

test("text sizes step S, M, L (the web's reader sizes)", () => {
  assert.equal(parseReaderTextSize("x"), "m");
  assert.equal(nextReaderTextSize("s"), "m");
  assert.ok(READER_TEXT_PX.l > READER_TEXT_PX.m && READER_TEXT_PX.m > READER_TEXT_PX.s);
});
