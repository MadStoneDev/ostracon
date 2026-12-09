// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { checkDisplayName, nameAndHandle, MAX_DISPLAY_NAME_LENGTH } from "@ostracon/shared/display-name";
import {
  connectFilter,
  joinState,
  joinTypeLabel,
  memberCountLabel,
  parseCommunityRules,
  isCommunityCategory,
  isModeratorRole,
} from "@ostracon/shared/community-rules";
import { threadComments, commentTotal } from "@ostracon/shared/comment-threads";
import { wordCount, minutesToRead, readTimeLabel, WORDS_PER_MINUTE } from "@ostracon/shared/story-rules";

test("display names: optional, trimmed, one line, at most 40 characters", () => {
  assert.deepEqual(checkDisplayName(undefined), { ok: true, value: null });
  assert.deepEqual(checkDisplayName("   "), { ok: true, value: null });
  assert.deepEqual(checkDisplayName("  Sal   Marin \n"), { ok: true, value: "Sal Marin" });
  assert.deepEqual(checkDisplayName("Sal\nMarin"), { ok: true, value: "Sal Marin" });
  assert.equal(checkDisplayName("x".repeat(MAX_DISPLAY_NAME_LENGTH)).ok, true);
  assert.equal(checkDisplayName("é".repeat(40)).ok, true, "characters, not bytes");
  assert.equal(checkDisplayName("x".repeat(41)).ok, false);
  assert.equal(checkDisplayName("<b>Sal</b>").ok, false);
  assert.equal(checkDisplayName(42).ok, false);
});

test("display names show as Name · @handle, else the handle", () => {
  assert.equal(nameAndHandle("Sal Marin", "saltandsignal"), "Sal Marin · @saltandsignal");
  assert.equal(nameAndHandle(null, "saltandsignal"), "@saltandsignal");
  assert.equal(nameAndHandle("  ", "saltandsignal"), "@saltandsignal");
});

test("Connect: filters, join states and labels", () => {
  assert.equal(connectFilter("stories"), "stories");
  assert.equal(connectFilter("nope"), "yours");
  assert.equal(connectFilter(undefined), "yours");
  assert.equal(joinState({ member: true, pendingRequest: false, joinType: "open" }), "joined");
  assert.equal(joinState({ member: false, pendingRequest: true, joinType: "approval_required" }), "requested");
  assert.equal(joinState({ member: false, pendingRequest: false, joinType: "approval_required" }), "request");
  assert.equal(joinState({ member: false, pendingRequest: false, joinType: "open" }), "join");
  assert.equal(joinState({ member: false, pendingRequest: false, joinType: null }), "join");
  assert.equal(joinTypeLabel("approval_required"), "Approval needed");
  assert.equal(joinTypeLabel("open"), "Open to join");
  assert.equal(memberCountLabel(1), "1 member");
  assert.equal(memberCountLabel(null), "0 members");
  assert.equal(memberCountLabel(999), "999 members");
  assert.equal(memberCountLabel(3249), "3.2k members");
  assert.equal(memberCountLabel(12000), "12k members");
  assert.equal(memberCountLabel(2_500_000), "2.5m members");
  assert.ok(isCommunityCategory("small_wins") && !isCommunityCategory("memes"));
  assert.ok(isModeratorRole("admin") && isModeratorRole("moderator") && !isModeratorRole("member"));
});

test("community rules: objects or strings, empty ones dropped", () => {
  assert.deepEqual(
    parseCommunityRules([
      { title: "Listen first.", description: "No advice unless asked." },
      { title: "  " },
      "Warn when it's heavy.",
      { title: "No NSFW", description: "" },
      7,
    ]),
    [
      { title: "Listen first.", description: "No advice unless asked." },
      { title: "Warn when it's heavy." },
      { title: "No NSFW" },
    ],
  );
  assert.deepEqual(parseCommunityRules(null), []);
});

test("comment replies sit under their comment, one level, oldest first", () => {
  const c = (id, parent_id, created_at) => ({ id, parent_id, created_at });
  const threads = threadComments([
    c("b", null, "2026-01-02T00:00:00Z"),
    c("r2", "a", "2026-01-03T00:00:00Z"),
    c("a", null, "2026-01-01T00:00:00Z"),
    c("r1", "a", "2026-01-02T00:00:00Z"),
    c("deep", "r1", "2026-01-04T00:00:00Z"), // older data nested deeper
    c("orphan", "gone", "2026-01-05T00:00:00Z"),
  ]);
  assert.deepEqual(
    threads.map((t) => [t.comment.id, t.replies.map((r) => r.id)]),
    [
      ["b", []],
      ["a", ["r1", "r2", "deep"]],
      ["orphan", []],
    ],
  );
  assert.equal(commentTotal(threads), 6);
});

test("word counts and reading time (230 words a minute)", () => {
  assert.equal(WORDS_PER_MINUTE, 230);
  assert.equal(wordCount("<p>One two&nbsp;three</p><p>four</p>"), 4);
  assert.equal(wordCount("<p></p>"), 0);
  assert.equal(wordCount(null), 0);
  assert.equal(minutesToRead(0), null);
  assert.equal(minutesToRead(null), null);
  assert.equal(minutesToRead(40), 1);
  assert.equal(minutesToRead(460), 2);
  assert.equal(minutesToRead(1000), 4);
  assert.equal(readTimeLabel(1000), "4 min read");
  assert.equal(readTimeLabel(0), null);
});
