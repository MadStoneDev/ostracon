// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json } from "../helpers.mjs";

const repost = await import("../../app/api/posts/[id]/repost/route.ts");
const mentions = await import("../../app/api/mentions/route.ts");

const POST = "f0230000-0000-4000-8000-000000000001";
const PAST = "2026-12-01T00:00:00+00:00";

beforeEach(() => {
  seed();
  fake.db.fragments = [
    { id: POST, user_id: ALICE, visibility: "public", allow_reposts: true, is_draft: false, deleted_at: null, published_at: PAST },
  ];
  fake.db.reposts = [];
  fake.db.notifications = [];
  fake.db.blocks = [];
});

const put = (id, as) => repost.PUT(req("PUT", `/api/posts/${id}/repost`, { as }), params({ id }));
const del = (id, as) => repost.DELETE(req("DELETE", `/api/posts/${id}/repost`, { as }), params({ id }));

test("repost: needs a session", async () => {
  const res = await put(POST);
  assert.equal(res.status, 401);
});

test("repost: reposts and notifies the author; undo removes both", async () => {
  let res = await put(POST, "bearer:bob");
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { reposted: true });
  assert.equal(fake.db.reposts.length, 1);
  assert.equal(fake.db.reposts[0].user_id, BOB);
  const n = fake.db.notifications.filter((x) => x.type === "repost");
  assert.equal(n.length, 1);
  assert.equal(n[0].user_id, ALICE);
  assert.equal(n[0].actor_id, BOB);

  res = await del(POST, "bearer:bob");
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { reposted: false });
  assert.equal(fake.db.reposts.length, 0);
  assert.equal(fake.db.notifications.filter((x) => x.type === "repost").length, 0);
});

test("repost: not your own post", async () => {
  const res = await put(POST, "bearer:alice");
  assert.equal(res.status, 400);
  assert.equal(fake.db.reposts.length, 0);
});

test("repost: refused when reposts are off, not public, anonymous or sensitive", async () => {
  for (const change of [
    { allow_reposts: false },
    { is_sensitive: true },
    { visibility: "followers" },
    { user_id: "00000000-0000-4000-a000-00000000a404" },
  ]) {
    fake.db.fragments = [{ ...fake.db.fragments[0], allow_reposts: true, visibility: "public", user_id: ALICE, ...change }];
    const res = await put(POST, "bearer:bob");
    assert.equal(res.status, 403, JSON.stringify(change));
  }
  assert.equal(fake.db.reposts.length, 0);
});

test("repost: drafts, removed and missing posts are not found", async () => {
  fake.db.fragments[0].is_draft = true;
  assert.equal((await put(POST, "bearer:bob")).status, 404);
  assert.equal((await put("not-a-uuid", "bearer:bob")).status, 404);
  assert.equal((await put("f0230000-0000-4000-8000-000000000099", "bearer:bob")).status, 404);
});

test("mentions: needs a session and a handle-shaped q", async () => {
  assert.equal((await mentions.GET(req("GET", "/api/mentions?q=sa"))).status, 401);
  const res = await mentions.GET(req("GET", "/api/mentions?q=%3Cscript%3E", { as: "bearer:bob" }));
  assert.equal(res.status, 400);
});
