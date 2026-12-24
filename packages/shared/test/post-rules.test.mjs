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
  assert.equal(
    anonymousConflict({ isAnonymous: true, visibility: "followers" }),
    "Anonymous posts can be Public or Link only, not Followers or Mutuals.",
  );
  assert.match(anonymousConflict({ isAnonymous: true, visibility: "mutuals" }), /Public or Link only/);
  assert.match(anonymousConflict({ isAnonymous: true, seriesTitle: "My thread" }), /Threads show your name/);
  assert.match(anonymousConflict({ isAnonymous: true, storyId: "s" }), /Stories show your name/);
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

// F.23: the meta line, reposts, sharing
import {
  QUOTE_UNAVAILABLE,
  canRepost,
  isEdited,
  postShareUrl,
  repostActionLabel,
  repostedByLine,
  visibilityDescription,
  visibilityLabel,
} from "../src/post-rules.ts";

test("visibility: public shows nothing; others a short label", () => {
  assert.equal(visibilityLabel("public"), null);
  assert.equal(visibilityLabel(undefined), null);
  assert.equal(visibilityLabel("followers"), "Followers");
  assert.equal(visibilityLabel("mutuals"), "Mutuals");
  assert.equal(visibilityLabel("ghost"), "Link only");
  assert.equal(visibilityLabel("members"), "Members");
  assert.equal(visibilityDescription("followers"), "Only your followers can see this");
  assert.equal(visibilityDescription("public"), null);
});

test("reposts: public, named, allowed", () => {
  assert.equal(canRepost({ visibility: "public", isAnonymous: false, allowReposts: true }), true);
  assert.equal(canRepost({ visibility: "public", isAnonymous: false }), true);
  assert.equal(canRepost({ visibility: "public", isAnonymous: false, isSensitive: true }), false, "sensitive: no reposts");
  assert.equal(canRepost({ visibility: "followers", isAnonymous: false }), false);
  assert.equal(canRepost({ visibility: "public", isAnonymous: true }), false);
  assert.equal(canRepost({ visibility: "public", allowReposts: false }), false);
  assert.equal(repostActionLabel(false), "Repost");
  assert.equal(repostActionLabel(true), "Undo repost");
  assert.equal(repostedByLine("Juno"), "Juno reposted");
  assert.equal(repostedByLine("Juno", true), "You reposted");
  assert.equal(QUOTE_UNAVAILABLE, "This post isn't available");
});

test("share and edited", () => {
  assert.equal(postShareUrl("abc"), "https://ostracon.app/post/abc");
  assert.equal(isEdited({ editedAt: "2026-12-11T00:00:00Z" }), true);
  assert.equal(isEdited({ editedAt: null }), false);
  assert.equal(isEdited({}), false);
});

test("who can see it: one list and the same words everywhere (F.30)", async () => {
  const { VISIBILITY_OPTIONS, audienceLabel, LINK_ONLY_NOTE, MEMBERS_ONLY_NOTE, visibilityLabel } = await import("../src/post-rules.ts");
  assert.deepEqual(VISIBILITY_OPTIONS.map((o) => o.label), ["Public", "Followers", "Mutuals", "Link only"]);
  assert.equal(audienceLabel("ghost"), "Link only");
  assert.equal(audienceLabel("mutuals"), "Mutuals");
  assert.equal(audienceLabel(undefined), "Public");
  assert.equal(visibilityLabel("ghost"), audienceLabel("ghost"), "the meta line and the picker agree");
  assert.equal(LINK_ONLY_NOTE, "Anyone with the link who is signed in can read it, and links can be forwarded.");
  assert.equal(MEMBERS_ONLY_NOTE, "Only signed-in members can read posts. Public posts can reach any member.");
  for (const o of VISIBILITY_OPTIONS) assert.doesNotMatch(`${o.label} ${o.detail}`, /unlisted|private/i);
});

test("the line beside Send: who and who can see it", async () => {
  const { postingSummary } = await import("../src/post-rules.ts");
  assert.equal(postingSummary({ username: "sal", anonymous: true, visibility: "public" }), "Anonymous · Public");
  assert.equal(postingSummary({ username: "sal", anonymous: true, visibility: "ghost" }), "Anonymous · Link only");
  assert.equal(postingSummary({ username: "sal", anonymous: false, visibility: "followers" }), "@sal · Followers");
  assert.equal(postingSummary({ username: null, anonymous: false, visibility: "mutuals" }), "You · Mutuals");
});

test("asking before a change that widens the audience or shows the name", async () => {
  const { anonymousNeedsAudience, modeRevealsName, threadRevealsName, revealNamePrompt, ANONYMOUS_AUDIENCE_PROMPT } = await import("../src/post-rules.ts");
  // Anonymous from Followers or Mutuals: pick Public or Link only first.
  assert.equal(anonymousNeedsAudience("followers"), true);
  assert.equal(anonymousNeedsAudience("mutuals"), true);
  // Already Public or Link only: going anonymous narrows nothing, so no question.
  assert.equal(anonymousNeedsAudience("public"), false);
  assert.equal(anonymousNeedsAudience("ghost"), false);
  assert.equal(ANONYMOUS_AUDIENCE_PROMPT.title, "Anonymous posts can be Public or Link only");
  assert.deepEqual(
    [ANONYMOUS_AUDIENCE_PROMPT.public, ANONYMOUS_AUDIENCE_PROMPT.linkOnly, ANONYMOUS_AUDIENCE_PROMPT.cancel],
    ["Public", "Link only", "Cancel"],
  );
  // An anonymous post becoming a thread or a chapter would show the name.
  assert.equal(modeRevealsName(true, "vent", "thread"), true);
  assert.equal(modeRevealsName(true, "vent", "story"), true);
  // Nothing to reveal: not anonymous, or staying a single post.
  assert.equal(modeRevealsName(false, "vent", "thread"), false);
  assert.equal(modeRevealsName(true, "vent", "vent"), false);
  assert.equal(modeRevealsName(true, "thread", "vent"), false);
  // Picking a thread while anonymous asks the same question (F.39).
  assert.equal(threadRevealsName(true, true), true);
  assert.equal(threadRevealsName(true, false), false, "Not in a thread reveals nothing");
  assert.equal(threadRevealsName(false, true), false);
  const ask = revealNamePrompt("sal");
  assert.equal(ask.title, "Threads and stories show your name. Post as @sal?");
  assert.deepEqual([ask.confirm, ask.cancel], ["Switch", "Cancel"]);
});

test("a new chapter's reposts: as sent, else the previous chapter's, else on", async () => {
  const { chapterAllowReposts } = await import("../src/post-rules.ts");
  assert.equal(chapterAllowReposts(false, true), false);
  assert.equal(chapterAllowReposts(true, false), true);
  assert.equal(chapterAllowReposts(undefined, false), false, "missing: the previous chapter kept them off");
  assert.equal(chapterAllowReposts(undefined, true), true);
  assert.equal(chapterAllowReposts(undefined, null), true, "the first chapter starts on");
});

test("a quote that went away: one code and one question", async () => {
  const { QUOTE_UNAVAILABLE_CODE, QUOTE_GONE_PROMPT } = await import("../src/post-rules.ts");
  assert.equal(QUOTE_UNAVAILABLE_CODE, "quote_unavailable");
  assert.equal(QUOTE_GONE_PROMPT.confirm, "Post without the quote");
  assert.equal(QUOTE_GONE_PROMPT.cancel, "Cancel");
});

test("publishing a quote draft checks the original again", async () => {
  const { quoteNeedsRecheck } = await import("../src/post-rules.ts");
  assert.equal(quoteNeedsRecheck({ quoteOf: "q", wasDraft: true, staysDraft: false }), true, "draft published");
  assert.equal(quoteNeedsRecheck({ quoteOf: "q", wasDraft: true, staysDraft: true }), false, "saved again as a draft");
  assert.equal(quoteNeedsRecheck({ quoteOf: "q", wasDraft: false, staysDraft: false }), false, "an edit to a live post");
  assert.equal(quoteNeedsRecheck({ quoteOf: "q", wasDraft: true, staysDraft: false, dropQuote: true }), false, "posting without it");
  assert.equal(quoteNeedsRecheck({ quoteOf: null, wasDraft: true, staysDraft: false }), false);
});

test("sensitive answer: asked only when crisis wording goes live unanswered (F.32)", async () => {
  const { needsSensitiveAnswer, CONFIRM_SENSITIVE_CODE, CONFIRM_SENSITIVE_PROMPT } = await import("../src/post-rules.ts");
  assert.equal(CONFIRM_SENSITIVE_CODE, "confirm_sensitive");
  assert.ok(CONFIRM_SENSITIVE_PROMPT.error.length > 0);
  const base = { isDraft: false, crisisWording: true, isSensitive: undefined };
  assert.equal(needsSensitiveAnswer(base), true, "new post");
  assert.equal(needsSensitiveAnswer({ ...base, isSensitive: true }), false, "answered yes");
  assert.equal(needsSensitiveAnswer({ ...base, isSensitive: false }), true, "false alone isn't an answer (F.33)");
  assert.equal(needsSensitiveAnswer({ ...base, isSensitive: false, sensitiveConfirmed: true }), false, "post as is");
  assert.equal(needsSensitiveAnswer({ ...base, sensitiveConfirmed: true }), false, "post as is, left out");
  assert.equal(
    needsSensitiveAnswer({ ...base, isSensitive: false, wasSensitive: true, wasPublished: true, textChanged: true }),
    true,
    "turned off while editing the words",
  );
  assert.equal(needsSensitiveAnswer({ ...base, crisisWording: false }), false, "no crisis wording");
  assert.equal(needsSensitiveAnswer({ ...base, isDraft: true }), false, "a draft");
  assert.equal(needsSensitiveAnswer({ ...base, wasPublished: false }), true, "a draft going live");
  assert.equal(needsSensitiveAnswer({ ...base, wasPublished: true }), false, "live, words unchanged");
  assert.equal(needsSensitiveAnswer({ ...base, wasPublished: true, textChanged: true }), true, "live, edited");
  assert.equal(needsSensitiveAnswer({ ...base, wasSensitive: true, textChanged: true }), false, "already sensitive");
});

test("going anonymous after publishing: asked once it's up with your name, and says what it can't undo (F.35)", async () => {
  const r = await import("../src/post-rules.ts");
  const NOTE = "People who were already notified may have seen your name.";
  assert.equal(r.anonymousAfterPublishing({ published: true, savedAnonymous: false }), true);
  assert.equal(r.anonymousAfterPublishing({ published: true, savedAnonymous: true }), false);
  assert.equal(r.anonymousAfterPublishing({ published: false, savedAnonymous: false }), false);
  assert.ok(r.ANONYMOUS_AFTER_PUBLISHING_PROMPT.body.endsWith(NOTE));
  assert.ok(r.anonymousAudienceBody(true).endsWith(NOTE));
  assert.equal(r.anonymousAudienceBody(false), r.ANONYMOUS_AUDIENCE_PROMPT.body);
  assert.equal(r.POST_CHANGED_MESSAGE, "This post changed. Reload to see the latest.");
});

test("a deleted community's posts: archived, and nobody can pick that audience (G.2)", async () => {
  const { ARCHIVED_VISIBILITY, VISIBILITY_OPTIONS, isArchived, visibilityLabel } = await import("../src/post-rules.ts");
  const { COMMUNITY_MOD_TEXT } = await import("../src/community-admin.ts");
  assert.equal(visibilityLabel(ARCHIVED_VISIBILITY), "Archived · community deleted");
  assert.ok(isArchived("archived") && !isArchived("members") && !isArchived(null));
  assert.ok(!VISIBILITY_OPTIONS.some((o) => o.value === ARCHIVED_VISIBILITY));
  assert.ok(COMMUNITY_MOD_TEXT.deleteBody.startsWith("Posts in this community will only be visible to the people who wrote them."));
});
