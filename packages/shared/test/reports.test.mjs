// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  POST_FLAG_REASONS,
  countWords,
  isPostFlagReason,
  isTopPriorityFlagReason,
  minDetailWords,
  postFlagReasonLabel,
} from "../src/reports.ts";

test("'worried about this person' is a reason, listed first, top priority", () => {
  assert.equal(POST_FLAG_REASONS[0].value, "worried");
  assert.match(POST_FLAG_REASONS[0].label, /worried about this person/i);
  assert.equal(isPostFlagReason("worried"), true);
  assert.equal(isTopPriorityFlagReason("worried"), true);
  assert.equal(isTopPriorityFlagReason("self_harm"), true);
  assert.equal(isTopPriorityFlagReason("spam"), false);
  assert.equal(isTopPriorityFlagReason(undefined), false);
});

test("worried and self-harm reports need no written detail; others need 15 words", () => {
  assert.equal(minDetailWords("worried"), 0);
  assert.equal(minDetailWords("self_harm"), 0);
  assert.equal(minDetailWords("spam"), 15);
});

test("unknown reasons are refused", () => {
  for (const v of ["", "WORRIED", "other", null, 3, "self-harm"]) {
    assert.equal(isPostFlagReason(v), false, String(v));
  }
});

test("labels and word counts", () => {
  assert.equal(postFlagReasonLabel("spam"), "Spam");
  assert.equal(postFlagReasonLabel("legacy_reason"), "legacy_reason");
  assert.equal(countWords("  one two\nthree  "), 3);
  assert.equal(countWords(""), 0);
});
