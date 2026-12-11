// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { checkDisplayName, personName, MAX_DISPLAY_NAME_LENGTH } from "@ostracon/shared/display-name";
import {
  connectHref,
  connectTab,
  connectTopic,
  topicLabel,
  joinState,
  joinTypeLabel,
  memberCountLabel,
  parseCommunityRules,
  isCommunityCategory,
  isModeratorRole,
  connectHeading,
  moderatorRoleLabel,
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

test("one name: the display name, else the handle", () => {
  assert.equal(personName("Sal Marin", "saltandsignal"), "Sal Marin");
  assert.equal(personName(null, "saltandsignal"), "@saltandsignal");
  assert.equal(personName("  ", "saltandsignal"), "@saltandsignal");
});

test("Connect: tabs, the topic filter, join states and labels", () => {
  assert.equal(connectTab("discover"), "discover");
  assert.equal(connectTab("nope"), "joined");
  assert.equal(connectTab(undefined), "joined");
  assert.equal(connectTopic("stories"), "stories");
  assert.equal(connectTopic("new"), null);
  assert.equal(connectTopic(undefined), null);
  assert.equal(topicLabel(null), "All topics");
  assert.equal(topicLabel("small_wins"), "Small wins");
  assert.equal(connectHref("joined"), "/connect");
  assert.equal(connectHref("joined", "stories"), "/connect", "Joined has no topic");
  assert.equal(connectHref("discover"), "/connect?tab=discover");
  assert.equal(connectHref("discover", "venting", "night"), "/connect?tab=discover&topic=venting&q=night");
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
  assert.equal(connectHeading("joined", null), "Your communities");
  assert.equal(connectHeading("discover", null), "All communities");
  assert.equal(connectHeading("discover", "stories"), "Stories");
  assert.equal(moderatorRoleLabel("admin", true), "owner");
  assert.equal(moderatorRoleLabel("admin", false), "admin");
  assert.equal(moderatorRoleLabel("moderator", false), "moderator");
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
