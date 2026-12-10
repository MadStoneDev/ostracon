/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_VIEWER_SETTINGS,
  authorLine,
  canActOnAuthor,
  countsAsNewFollowingPost,
  coverLabel,
  coversFor,
  isMine,
  kickerFor,
  mergePage,
  metaParts,
  quoteCardText,
  repostChoices,
  withReposted,
  postReactionSet,
  viewerSettingsFrom,
} from "./post-view.ts";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";

const post = { isOwn: false, isNsfw: false, contentWarning: null as string | null, mutedTags: [] as string[] };

test("a content warning collapses the post unless the reader expands them, or it's theirs", () => {
  const p = { ...post, contentWarning: " grief " };
  assert.deepEqual(coversFor(p, DEFAULT_VIEWER_SETTINGS), [{ kind: "cw", warning: "grief" }]);
  assert.deepEqual(coversFor(p, { ...DEFAULT_VIEWER_SETTINGS, expandContentWarnings: true }), []);
  assert.deepEqual(coversFor({ ...p, isOwn: true }, DEFAULT_VIEWER_SETTINGS), []);
  assert.deepEqual(coversFor({ ...post, contentWarning: "   " }, DEFAULT_VIEWER_SETTINGS), []);
  assert.deepEqual(coverLabel({ kind: "cw", warning: "grief" }), { title: "Content warning: grief", action: "Tap to read" });
});

test("NSFW posts the server sent are blurred unless the reader turned blur off", () => {
  const p = { ...post, isNsfw: true };
  assert.deepEqual(coversFor(p, DEFAULT_VIEWER_SETTINGS), [{ kind: "nsfw" }]);
  assert.deepEqual(coversFor(p, { ...DEFAULT_VIEWER_SETTINGS, blurNsfw: false }), []);
  assert.deepEqual(coversFor({ ...p, isOwn: true }, DEFAULT_VIEWER_SETTINGS), []);
});

test("muted tags come first, then the CW, then the blur", () => {
  const p = { isOwn: false, isNsfw: true, contentWarning: "cw", mutedTags: ["spoilers"] };
  assert.deepEqual(
    coversFor(p, DEFAULT_VIEWER_SETTINGS).map((c) => c.kind),
    ["muted", "cw", "nsfw"],
  );
});

test("viewer settings default like the web's", () => {
  assert.deepEqual(viewerSettingsFrom(null), { expandContentWarnings: false, blurNsfw: true });
  assert.deepEqual(viewerSettingsFrom({ expand_content_warnings: true, blur_sensitive_content: false }), {
    expandContentWarnings: true,
    blurNsfw: false,
  });
});

test("anonymous posts are mine only with my fragment_authors row", () => {
  assert.equal(isMine({ userId: "me" }, "me", null, "p1"), true);
  assert.equal(isMine({ userId: ANONYMOUS_USER_ID }, "me", new Set(["p1"]), "p1"), true);
  assert.equal(isMine({ userId: ANONYMOUS_USER_ID }, "me", new Set(["p2"]), "p1"), false);
  assert.equal(isMine({ userId: "them" }, "me", new Set(["p1"]), "p1"), false);
});

test("no follow, block, message or report-user for the Anonymous placeholder or yourself", () => {
  assert.equal(canActOnAuthor(ANONYMOUS_USER_ID, "me"), false);
  assert.equal(canActOnAuthor("me", "me"), false);
  assert.equal(canActOnAuthor(null, "me"), false);
  assert.equal(canActOnAuthor("them", "me"), true);
});

test("the reaction set follows the post", () => {
  assert.equal(postReactionSet({ postType: "vent", isNsfw: false }), "vent");
  assert.equal(postReactionSet({ postType: "thread" }), "story");
  assert.equal(postReactionSet({ postType: "story", isNsfw: true }), "after_dark");
});

test("author lines and kickers", () => {
  assert.equal(authorLine({ username: "sal", displayName: "Sal Marin" }, false), "Sal Marin");
  assert.equal(authorLine({ username: "sal", displayName: null }, false), "@sal");
  assert.equal(authorLine({ username: "Anonymous" }, true), "Anonymous");
  assert.equal(kickerFor({ story: { title: "The Lighthouse Keeper", chapter: 4 } }), "The Lighthouse Keeper · Ch. 4");
  assert.equal(kickerFor({ threadTitle: "Night shifts" }), "Thread · Night shifts");
  assert.equal(kickerFor({}), null);
});

test("pages drop posts already shown", () => {
  assert.deepEqual(
    mergePage([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }, { id: "c" }]).map((p) => p.id),
    ["a", "b", "c"],
  );
});

test("the new-posts banner counts only what Following would show", () => {
  const row = { user_id: "f", community_id: null, is_draft: false, published_at: null, visibility: "public", is_anonymous: false };
  const following = new Set(["f"]);
  const communities = new Set(["c"]);
  assert.equal(countsAsNewFollowingPost(row, "me", following, communities), true);
  assert.equal(countsAsNewFollowingPost({ ...row, is_draft: true }, "me", following, communities), false);
  assert.equal(countsAsNewFollowingPost({ ...row, visibility: "ghost" }, "me", following, communities), false);
  assert.equal(countsAsNewFollowingPost({ ...row, user_id: "me" }, "me", following, communities), false);
  assert.equal(countsAsNewFollowingPost({ ...row, user_id: "stranger" }, "me", following, communities), false);
  assert.equal(countsAsNewFollowingPost({ ...row, user_id: ANONYMOUS_USER_ID }, "me", following, communities), false);
  assert.equal(
    countsAsNewFollowingPost({ ...row, user_id: ANONYMOUS_USER_ID, community_id: "c" }, "me", following, communities),
    true,
  );
  const future = new Date(Date.now() + 3_600_000).toISOString();
  assert.equal(countsAsNewFollowingPost({ ...row, published_at: future }, "me", following, communities), false);
});

// F.23

test("meta line: community, a lock for non-public posts, edited", () => {
  assert.deepEqual(metaParts({ community: { name: "Night Shift" }, visibility: "public", editedAt: null }), {
    community: "Night Shift",
    lock: null,
    edited: false,
  });
  assert.deepEqual(metaParts({ visibility: "followers", editedAt: "2026-12-11T00:00:00Z" }), {
    community: null,
    lock: { label: "Followers", description: "Only your followers can see this" },
    edited: true,
  });
});

test("quote card: the original's words, its warning, or not available", () => {
  const q = {
    id: "q",
    available: true as const,
    author: { id: "n", username: "nora", displayName: "Nora", avatarUrl: null },
    title: null,
    excerpt: "Lost one tonight.",
    publishedAt: null,
    contentWarning: null as string | null,
    isNsfw: false,
  };
  assert.deepEqual(quoteCardText(q, DEFAULT_VIEWER_SETTINGS), { available: true, author: "Nora", title: null, body: "Lost one tonight.", covered: false });
  assert.equal(quoteCardText({ ...q, contentWarning: "grief" }, DEFAULT_VIEWER_SETTINGS)?.available && "covered", "covered");
  const cw = quoteCardText({ ...q, contentWarning: "grief" }, DEFAULT_VIEWER_SETTINGS);
  assert.equal(cw && cw.available ? cw.body : "", "Content warning: grief");
  const open = quoteCardText({ ...q, contentWarning: "grief" }, { ...DEFAULT_VIEWER_SETTINGS, expandContentWarnings: true });
  assert.equal(open && open.available ? open.body : "", "Lost one tonight.");
  assert.deepEqual(quoteCardText({ id: "q", available: false }, DEFAULT_VIEWER_SETTINGS), { available: false, text: "This post isn't available" });
  assert.equal(quoteCardText(null, DEFAULT_VIEWER_SETTINGS), null);
});

test("reposts: choices and the optimistic toggle", () => {
  assert.deepEqual(repostChoices({ isOwn: false }), ["repost", "quote"]);
  assert.deepEqual(repostChoices({ isOwn: true }), ["quote"]);
  const p = { viewerReposted: false, repostCount: 2 };
  assert.deepEqual(withReposted(p, true), { viewerReposted: true, repostCount: 3 });
  assert.equal(withReposted(p, false), p);
  assert.deepEqual(withReposted({ viewerReposted: true }, false), { viewerReposted: false, repostCount: 0 });
});
