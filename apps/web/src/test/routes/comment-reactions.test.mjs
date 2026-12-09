// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, cookieAs, exhaust, req, params, json } from "../helpers.mjs";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import { LIKE_REACTION_TYPE_ID } from "@ostracon/shared/reactions";

const route = await import("../../app/api/comments/[id]/reactions/route.ts");
const actions = await import("../../actions/comment-reaction-actions.ts");

const POST = "f0570000-0000-4000-8000-000000000001";
const DRAFT = "f0570000-0000-4000-8000-000000000002";
/** Bob's comment on Alice's post. */
const BOBS = "c0330000-0000-4000-8000-000000000001";
/** Alice's comment on her own anonymous post: "Anonymous · author". */
const ANON = "c0330000-0000-4000-8000-000000000002";
/** Bob's comment, removed by moderators. */
const REMOVED = "c0330000-0000-4000-8000-000000000003";
/** On a draft. */
const ON_DRAFT = "c0330000-0000-4000-8000-000000000004";
const MISSING = "c0330000-0000-4000-8000-0000000000ff";

beforeEach(() => {
  seed();
  fake.db.fragments = [
    { id: POST, user_id: ALICE, is_draft: false, deleted_at: null },
    { id: DRAFT, user_id: BOB, is_draft: true, deleted_at: null },
  ];
  fake.db.fragment_comments = [
    { id: BOBS, fragment_id: POST, user_id: BOB, deleted_at: null },
    { id: ANON, fragment_id: POST, user_id: ANONYMOUS_USER_ID, deleted_at: null },
    { id: REMOVED, fragment_id: POST, user_id: BOB, deleted_at: "2026-12-01T00:00:00Z" },
    { id: ON_DRAFT, fragment_id: DRAFT, user_id: BOB, deleted_at: null },
  ];
  fake.db.comment_authors = [{ comment_id: ANON, user_id: ALICE }];
  fake.db.comment_reactions = [];
  fake.db.blocked_users = [];
});

const put = (id, opts) => route.PUT(req("PUT", `/api/comments/${id}/reactions`, opts), params({ id }));
const del = (id, opts) => route.DELETE(req("DELETE", `/api/comments/${id}/reactions`, opts), params({ id }));
const likes = (id) => fake.db.comment_reactions.filter((r) => r.comment_id === id);
const notes = () => fake.rpcCalls.filter((c) => c.name === "create_notification");

test("signed out: 401; bad id: 404; nothing written", async () => {
  assert.equal((await put(BOBS, {})).status, 401);
  assert.equal((await del(BOBS, {})).status, 401);
  assert.equal((await put(BOBS, { as: "bearer:nobody" })).status, 401);
  assert.equal((await put("not-a-uuid", { as: "bearer:alice" })).status, 404);
  assert.deepEqual(fake.db.comment_reactions, []);
});

test("Bearer: like (idempotent), notify the author once, then unlike (idempotent)", async () => {
  let res = await put(BOBS, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { liked: true, likeCount: 1 });
  assert.equal(likes(BOBS)[0].user_id, ALICE);
  assert.equal(likes(BOBS)[0].type, LIKE_REACTION_TYPE_ID);
  assert.deepEqual(notes().map((c) => [c.uid, c.args.p_user_id, c.args.p_type, c.args.p_comment_id]), [
    [ALICE, BOB, "comment_reaction", BOBS],
  ]);

  res = await put(BOBS, { as: "bearer:alice" });
  assert.deepEqual(await json(res), { liked: true, likeCount: 1 });
  assert.equal(likes(BOBS).length, 1);
  assert.equal(notes().length, 1, "liking again doesn't notify again");

  res = await del(BOBS, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { liked: false, likeCount: 0 });
  res = await del(BOBS, { as: "bearer:alice" });
  assert.deepEqual(await json(res), { liked: false, likeCount: 0 });
});

test("hidden, removed or missing comments, and drafts: 404", async () => {
  for (const id of [REMOVED, ON_DRAFT, MISSING]) {
    assert.equal((await put(id, { as: "bearer:alice" })).status, 404, id);
  }
  assert.deepEqual(fake.db.comment_reactions, []);
});

test("unliking works even once the comment is removed", async () => {
  fake.db.comment_reactions.push({ id: "r1", comment_id: REMOVED, user_id: ALICE, type: LIKE_REACTION_TYPE_ID });
  const res = await del(REMOVED, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(likes(REMOVED), []);
});

test("blocks: either way refuses a like on a named comment", async () => {
  fake.db.blocked_users = [{ blocker_id: BOB, blocked_id: ALICE }];
  let res = await put(BOBS, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  fake.db.blocked_users = [{ blocker_id: ALICE, blocked_id: BOB }];
  res = await put(BOBS, { as: "bearer:alice" });
  assert.equal(res.status, 403);
  assert.deepEqual(fake.db.comment_reactions, []);
  assert.deepEqual(notes(), []);
});

test("anonymous comments: notify through the placeholder; a block isn't revealed", async () => {
  let res = await put(ANON, { as: "bearer:bob" });
  assert.equal(res.status, 200);
  assert.deepEqual(notes().map((c) => c.args.p_user_id), [ANONYMOUS_USER_ID]);
  assert.equal(JSON.stringify(await json(await put(ANON, { as: "bearer:bob" }))).includes(ALICE), false);

  // Alice blocked Bob: his like still goes in (no oracle), but no notification.
  await del(ANON, { as: "bearer:bob" });
  fake.rpcCalls.length = 0;
  fake.db.blocked_users = [{ blocker_id: ALICE, blocked_id: BOB }];
  res = await put(ANON, { as: "bearer:bob" });
  assert.equal(res.status, 200);
  assert.equal(likes(ANON).length, 1);
  assert.deepEqual(notes(), []);
});

test("your own comment, anonymous or not: liked, nobody notified", async () => {
  assert.equal((await put(ANON, { as: "bearer:alice" })).status, 200);
  assert.equal((await put(BOBS, { as: "bearer:bob" })).status, 200);
  assert.deepEqual(notes(), []);
});

test("account rules and the write rate limit", async () => {
  assert.equal((await put(BOBS, { as: "bearer:sam" })).status, 403);
  exhaust("ratelimit:write", ALICE, 20);
  const res = await put(BOBS, { as: "bearer:alice" });
  assert.equal(res.status, 429);
  fake.redis.down = true;
  assert.equal((await put(BOBS, { as: "bearer:bob" })).status, 503);
  assert.deepEqual(fake.db.comment_reactions, []);
  void SAM;
});

test("signed-in clients can't write comment_reactions directly (migration 018)", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient("https://supabase.test", "anon-key", {
    global: { headers: { Authorization: "Bearer tok-alice" } },
  });
  const { error } = await client
    .from("comment_reactions")
    .insert({ comment_id: BOBS, user_id: ALICE, type: LIKE_REACTION_TYPE_ID });
  assert.equal(error?.code, "42501");
});

test("the web's button runs the same code: toggles, with the count", async () => {
  cookieAs(ALICE);
  let result = await actions.toggleCommentReaction(BOBS);
  assert.deepEqual(result, { success: true, data: { liked: true, likeCount: 1 } });
  assert.equal(notes().length, 1);
  result = await actions.toggleCommentReaction(BOBS);
  assert.deepEqual(result, { success: true, data: { liked: false, likeCount: 0 } });

  fake.db.blocked_users = [{ blocker_id: BOB, blocked_id: ALICE }];
  result = await actions.toggleCommentReaction(BOBS);
  assert.equal(result.success, false);
  assert.equal((await actions.toggleCommentReaction(BOBS, "heart")).error, "Unknown reaction");

  cookieAs(null);
  assert.equal((await actions.toggleCommentReaction(BOBS)).error, "Not authenticated");
});
