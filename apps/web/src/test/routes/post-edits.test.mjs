// Run with: npm test
// F.35 (docs/audits/f30-f33-review.md #2, #5): an edit keeps what it leaves
// out, a stale edit is refused (409 post_changed), and the community's rules
// are checked every time something goes live.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, fake, seed, req, params, json, cookieAs } from "../helpers.mjs";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";

const postById = await import("../../app/api/posts/[id]/route.ts");
const actions = await import("../../actions/fragment-actions.ts");

const POST = "f3500000-0000-4000-8000-000000000001";
const K1 = "c3500000-0000-4000-8000-000000000001";
const K2 = "c3500000-0000-4000-8000-000000000002";
const STORY = "5f350000-0000-4000-8000-000000000001";
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const inMs = (ms) => new Date(Date.now() + ms).toISOString();

const patch = (body, id = POST) => postById.PATCH(req("PATCH", `/api/posts/${id}`, { as: "bearer:alice", body }), params({ id }));
const row = () => fake.db.fragments.find((f) => f.id === POST);
const CHANGED = "This post changed. Reload to see the latest.";

const LIVE = {
  id: POST, user_id: ALICE, title: "T", content: "<p>words</p>", comments_open: false, reactions_open: false, is_nsfw: true,
  is_draft: false, community_id: K1, created_at: ago(864e5), updated_at: ago(864e5), published_at: ago(36e5), visibility: "ghost",
  is_anonymous: false, content_warning: "food", allow_reposts: false, quote_of: null, is_sensitive: true, story_id: null,
  series_title: null, series_slug: null, series_position: null, deleted_at: null, revision: 3,
};

beforeEach(() => {
  seed();
  fake.db.fragments = [{ ...LIVE }];
  fake.db.fragments_tags = [];
  fake.db.fragment_authors = [];
  fake.db.notifications = [];
  fake.db.posts_moderation = [];
  fake.db.communities = [
    { id: K1, name: "k1", post_permission: "members" },
    { id: K2, name: "k2", post_permission: "members" },
  ];
  fake.db.community_members = [{ community_id: K1, user_id: ALICE, role: "member" }];
  fake.db.community_bans = [];
  fake.db.stories = [{ id: STORY, user_id: ALICE, title: "S", is_nsfw: false, content_warning: null, community_id: K1 }];
});

const KEPT = ["comments_open", "reactions_open", "is_nsfw", "is_draft", "community_id", "published_at", "visibility", "content_warning", "allow_reposts", "is_sensitive", "is_anonymous"];
const kept = () => Object.fromEntries(KEPT.map((k) => [k, row()[k]]));

test("the API: fields left out keep their value", async () => {
  const before = kept();
  const res = await patch({ title: "New" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { id: POST, revision: 4 });
  assert.equal(row().title, "New");
  assert.equal(row().content, "<p>words</p>");
  assert.deepEqual(kept(), before);
});

test("the web's action: the same, and an anonymous post stays anonymous", async () => {
  cookieAs(ALICE);
  Object.assign(row(), { user_id: ANONYMOUS_USER_ID, is_anonymous: true });
  fake.db.fragment_authors = [{ fragment_id: POST, user_id: ALICE }];
  const before = kept();
  const r = await actions.updateFragment(POST, { content: "<p>fixed</p>" });
  assert.deepEqual(r, { success: true, data: { revision: 4 } });
  assert.equal(row().content, "<p>fixed</p>");
  assert.equal(row().title, "T");
  assert.deepEqual(kept(), before);
  // Not a boolean isn't false either.
  await actions.updateFragment(POST, { content: "<p>again</p>", isAnonymous: null });
  assert.equal(row().is_anonymous, true);
});

test("an edit based on an older version is refused, and nothing changes", async () => {
  const res = await patch({ title: "Old", isAnonymous: false, revision: 2 });
  assert.equal(res.status, 409);
  const body = await json(res);
  assert.equal(body.error, CHANGED);
  assert.equal(body.code, "post_changed");
  assert.deepEqual(row(), LIVE);
  assert.equal((await patch({ title: "Now", revision: 3 })).status, 200);
  assert.equal((await patch({ title: "x", revision: "3" })).status, 400);
  cookieAs(ALICE);
  const r = await actions.updateFragment(POST, { content: "<p>x</p>", revision: 3 });
  assert.equal(r.code, "post_changed");
});

test("a save that was paused while the post became anonymous can't put the name back", async () => {
  // The other tab's change lands while this one is checking the text.
  let raced = false;
  fake.beforeUpdate = (name) => {
    if (name !== "fragments" || raced) return;
    raced = true;
    Object.assign(row(), { is_anonymous: true, user_id: ANONYMOUS_USER_ID, revision: 4 });
  };
  const res = await patch({ title: "Paused" });
  assert.equal(raced, true);
  assert.equal(res.status, 409);
  assert.equal((await json(res)).code, "post_changed");
  assert.equal(row().is_anonymous, true);
  assert.equal(row().title, "T");
});

test("putting the name back on a published post needs the version it was based on", async () => {
  Object.assign(row(), { user_id: ANONYMOUS_USER_ID, is_anonymous: true });
  fake.db.fragment_authors = [{ fragment_id: POST, user_id: ALICE }];
  assert.equal((await patch({ isAnonymous: false })).status, 409);
  assert.equal(row().is_anonymous, true);
  assert.equal((await patch({ isAnonymous: false, revision: 3 })).status, 200);
  assert.equal(row().is_anonymous, false);
});

test("anonymous is checked against the audience the post has", async () => {
  Object.assign(row(), { visibility: "followers" });
  assert.equal((await patch({ isAnonymous: true, revision: 3 })).status, 400);
  assert.equal(row().is_anonymous, false);
});

const ban = () => (fake.db.community_bans = [{ community_id: K1, user_id: ALICE, expires_at: null }]);
const leave = () => (fake.db.community_members = []);
const modsOnly = () => (fake.db.communities[0].post_permission = "mods");

test("publishing a community draft: membership, bans and permission are checked again", async () => {
  for (const change of [ban, leave, modsOnly]) {
    seedDraft();
    change();
    const res = await patch({ isDraft: false });
    assert.equal(res.status, 403, change.toString());
    assert.equal(row().is_draft, true);
    // Still a draft: it can be saved.
    assert.equal((await patch({ title: "Still mine" })).status, 200);
  }
  seedDraft();
  assert.equal((await patch({ isDraft: false })).status, 200);
  assert.equal(row().community_id, K1);
});

test("scheduling one, or changing one that's still scheduled, is checked too", async () => {
  fake.db.subscriptions = [{ profile_id: ALICE, status: "active", current_period_end: inMs(864e5) }];
  seedDraft();
  ban();
  assert.equal((await patch({ isDraft: false, scheduledFor: inMs(36e5) })).status, 403);
  Object.assign(row(), { is_draft: true, scheduled_for: inMs(36e5), published_at: null });
  assert.equal((await patch({ title: "Later" })).status, 403);
});

test("publishing a draft chapter checks its story's community", async () => {
  seedDraft();
  Object.assign(row(), { story_id: STORY });
  ban();
  assert.equal((await patch({ isDraft: false })).status, 403);
  assert.equal(row().is_draft, true);
});

test("a typo fix on a live post works after a ban; moving it doesn't", async () => {
  ban();
  assert.equal((await patch({ content: "<p>word</p>" })).status, 200);
  Object.assign(row(), { story_id: STORY });
  assert.equal((await patch({ content: "<p>words</p>" })).status, 200);
  Object.assign(row(), { story_id: null });
  assert.equal((await patch({ communityId: K2 })).status, 403);
  assert.equal(row().community_id, K1);
});

/**
 * The answer to a 409 is about the text it was asked about: a resend with
 * other words is judged afresh (F.36, audit #15).
 */
const CRISIS = "<p>honestly I might just kms tonight</p>";

test("after confirm_sensitive, a changed payload is checked again", async () => {
  Object.assign(row(), { is_sensitive: false });
  const before = { ...row() };
  let res = await patch({ content: CRISIS });
  assert.equal((await json(res)).code, "confirm_sensitive");
  assert.deepEqual(row(), before, "nothing saved, not even the version");
  // Other crisis words, still no answer: asked again.
  res = await patch({ content: `${CRISIS}<p>really</p>` });
  assert.equal((await json(res)).code, "confirm_sensitive");
  // The words taken out: no answer needed.
  assert.equal((await patch({ content: "<p>a long night</p>" })).status, 200);
  assert.equal(row().content, "<p>a long night</p>");
  // "Post as is" counts for that save only.
  assert.equal((await patch({ content: CRISIS, sensitiveConfirmed: true })).status, 200);
  assert.equal((await patch({ content: `${CRISIS}<p>again</p>` })).status, 409);
});

test("after confirm_sensitive, a scheduled post keeps the time and text of the resend", async () => {
  fake.db.subscriptions = [{ profile_id: ALICE, status: "active", current_period_end: inMs(20 * 864e5) }];
  seedDraft();
  Object.assign(row(), { is_sensitive: false });
  const first = inMs(36e5), second = inMs(72e5);
  assert.equal((await patch({ isDraft: false, scheduledFor: first, content: CRISIS })).status, 409);
  assert.equal(row().scheduled_for ?? null, null);
  const changed = `${CRISIS}<p>edited since</p>`;
  assert.equal((await patch({ isDraft: false, scheduledFor: second, content: changed, isSensitive: true })).status, 200);
  assert.deepEqual([row().scheduled_for, row().content, row().is_sensitive, row().published_at], [second, changed, true, null]);
});

test("after post_changed: the old version is refused whatever is sent; the new one saves what was sent last", async () => {
  assert.equal((await patch({ title: "Theirs" })).status, 200); // version 4
  for (const title of ["Mine", "Mine, changed"]) {
    const res = await patch({ title, revision: 3 });
    assert.equal(res.status, 409);
    assert.equal((await json(res)).code, "post_changed");
    assert.equal(row().title, "Theirs");
  }
  assert.equal((await patch({ title: "Mine, changed", revision: 4 })).status, 200);
  assert.equal(row().title, "Mine, changed");
});

function reset() {
  fake.db.fragments = [{ ...LIVE }];
  fake.db.communities[0].post_permission = "members";
  fake.db.community_members = [{ community_id: K1, user_id: ALICE, role: "member" }];
  fake.db.community_bans = [];
  fake.db.notifications = [];
}
function seedDraft() {
  reset();
  Object.assign(row(), { is_draft: true, published_at: null });
}
