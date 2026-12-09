// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { anonymousConflict, normaliseContentWarning } from "../src/post-rules.ts";
import { ANONYMOUS_USER_ID, isAnonymousAuthor } from "../src/anonymous.ts";

test("content warning: trimmed, collapsed, empty is none, 60 max", () => {
  assert.deepEqual(normaliseContentWarning("  grief,   loss "), { ok: true, value: "grief, loss" });
  assert.deepEqual(normaliseContentWarning("   "), { ok: true, value: null });
  assert.deepEqual(normaliseContentWarning(undefined), { ok: true, value: null });
  assert.deepEqual(normaliseContentWarning("x".repeat(60)), { ok: true, value: "x".repeat(60) });
  assert.equal(normaliseContentWarning("x".repeat(61)).ok, false);
  assert.equal(normaliseContentWarning(5).ok, false);
  // Counted in characters, not UTF-16 units.
  assert.equal(normaliseContentWarning("😢".repeat(60)).ok, true);
});

test("anonymous posts: public or ghost, never a thread or story", () => {
  assert.equal(anonymousConflict({ isAnonymous: false, visibility: "followers", seriesTitle: "S" }), null);
  assert.equal(anonymousConflict({ isAnonymous: true, visibility: "public" }), null);
  assert.equal(anonymousConflict({ isAnonymous: true, visibility: "ghost" }), null);
  assert.equal(anonymousConflict({ isAnonymous: true }), null);
  assert.match(anonymousConflict({ isAnonymous: true, visibility: "followers" }), /followers/);
  assert.match(anonymousConflict({ isAnonymous: true, visibility: "mutuals" }), /mutuals/);
  assert.match(anonymousConflict({ isAnonymous: true, seriesTitle: "My thread" }), /thread/);
  assert.match(anonymousConflict({ isAnonymous: true, storyId: "s" }), /Stories can't be anonymous/);
  assert.equal(anonymousConflict({ isAnonymous: false, storyId: "s" }), null);
  assert.equal(anonymousConflict({ isAnonymous: true, seriesTitle: "  " }), null);
});

test("the placeholder id matches migration 007", () => {
  assert.equal(ANONYMOUS_USER_ID, "00000000-0000-4000-a000-00000000a404");
  assert.equal(isAnonymousAuthor(ANONYMOUS_USER_ID), true);
  assert.equal(isAnonymousAuthor("aaaaaaaa-0000-0000-0000-000000000001"), false);
  assert.equal(isAnonymousAuthor(null), false);
});

test("comments line: text only", async () => {
  const { commentCountLabel, commentsLine } = await import("../src/post-rules.ts");
  assert.equal(commentCountLabel(0), "0 comments");
  assert.equal(commentCountLabel(1), "1 comment");
  assert.equal(commentsLine(true, 9), "9 comments");
  assert.equal(commentsLine(false, 0), "Comments off");
  assert.equal(commentsLine(false, 2), "2 comments · Comments off");
});
