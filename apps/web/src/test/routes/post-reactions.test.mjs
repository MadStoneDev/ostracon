// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json } from "../helpers.mjs";

const reaction = await import("../../app/api/posts/[id]/reaction/route.ts");
const people = await import("../../app/api/posts/[id]/people/route.ts");

const POST = "f0180000-0000-4000-8000-000000000001";
const T = (n) => `2026-12-10T00:00:${String(n).padStart(2, "0")}+00:00`;
const P = (n) => `e0180000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

/** One row per person and post, as the database keeps it (migration 019). */
let rows;

beforeEach(() => {
  seed();
  rows = [];
  fake.db.fragments = [{ id: POST, user_id: ALICE, is_draft: false, deleted_at: null }];
  fake.rpc.fragment_reaction_summaries = ({ p_fragment_ids }, uid) => ({
    data: p_fragment_ids
      .filter((id) => id === POST)
      .map((id) => {
        const counts = {};
        for (const r of rows) counts[r.key] = (counts[r.key] ?? 0) + 1;
        return {
          fragment_id: id,
          reaction_set: "vent",
          counts,
          viewer_reaction: rows.find((r) => r.user === uid)?.key ?? null,
        };
      }),
    error: null,
  });
  fake.rpc.set_fragment_reaction = ({ p_reaction }, uid) => {
    rows = rows.filter((r) => r.user !== uid);
    if (p_reaction) rows.push({ user: uid, key: p_reaction });
    return { data: p_reaction, error: null };
  };
  // 31 people hugged; P(1) is the newest.
  const huggers = Array.from({ length: 31 }, (_, i) => ({
    user_id: P(i + 1),
    username: `p${i + 1}`,
    display_name: i === 0 ? "First" : null,
    avatar_url: null,
    at: T(59 - i),
  }));
  fake.rpc.fragment_people_counts = ({ p_fragment_id }) => ({
    data: p_fragment_id === POST ? { comments: 2, "vent.heard": 0, "vent.hug": 31, "vent.same": 0, "vent.strength": 0 } : null,
    error: null,
  });
  fake.rpc.fragment_people = ({ p_tab, p_before_at, p_before_user, p_limit }) => {
    const list = p_tab === "vent.hug" ? huggers : [];
    const after = p_before_at
      ? list.filter((r) => r.at < p_before_at || (r.at === p_before_at && r.user_id < p_before_user))
      : list;
    return { data: after.slice(0, p_limit), error: null };
  };
});

const put = (body, opts) => reaction.PUT(req("PUT", `/api/posts/${POST}/reaction`, { body, ...opts }), params({ id: POST }));
const del = (opts) => reaction.DELETE(req("DELETE", `/api/posts/${POST}/reaction`, opts), params({ id: POST }));
const get = (id, qs, opts) => people.GET(req("GET", `/api/posts/${id}/people${qs}`, opts), params({ id }));

test("reaction: one per person; another replaces it, DELETE removes it", async () => {
  let res = await put({ reaction: "vent.heard" }, { as: "bearer:bob" });
  assert.equal(res.status, 200);
  res = await put({ reaction: "vent.hug" }, { as: "bearer:bob" });
  const body = await json(res);
  assert.equal(body.reactions.viewerReaction, "vent.hug");
  assert.equal(body.reactions.counts["vent.heard"], 0);
  assert.equal(body.reactions.counts["vent.hug"], 1);
  res = await del({ as: "bearer:bob" });
  assert.equal((await json(res)).reactions.viewerReaction, null);
  assert.deepEqual(rows, []);
});

test("reaction: a reaction from another set is refused before the database", async () => {
  const res = await put({ reaction: "after_dark.hot" }, { as: "bearer:bob" });
  assert.equal(res.status, 400);
  assert.equal(fake.rpcCalls.filter((c) => c.name === "set_fragment_reaction").length, 0);
  assert.equal((await put({ reaction: "nope" }, { as: "bearer:bob" })).status, 400);
});

test("people: signed out 401; unknown post 404; bad tab or cursor 400", async () => {
  assert.equal((await get(POST, "", {})).status, 401);
  assert.equal((await get("nope", "", { as: "bearer:alice" })).status, 404);
  assert.equal((await get("f0180000-0000-4000-8000-0000000000ff", "", { as: "bearer:alice" })).status, 404);
  assert.equal((await get(POST, "?tab=after_dark.hot", { as: "bearer:alice" })).status, 400);
  assert.equal((await get(POST, "?tab=vent.hug&cursor=junk", { as: "bearer:alice" })).status, 400);
});

test("people: tabs (Comments first, Reposts last) with counts, then pages of people", async () => {
  let res = await get(POST, "", { as: "bearer:alice" });
  assert.equal(res.status, 200);
  let body = await json(res);
  assert.equal(body.tab, "comments");
  assert.deepEqual(body.tabs.map((t) => [t.key, t.label, t.count]), [
    ["comments", "Comments", 2],
    ["vent.heard", "Heard", 0],
    ["vent.hug", "Hug", 31],
    ["vent.same", "Same", 0],
    ["vent.strength", "Strength", 0],
    ["reposts", "Reposts", 0],
  ]);
  assert.deepEqual(body.people, []);
  assert.equal(body.nextCursor, null);

  res = await get(POST, "?tab=vent.hug", { as: "bearer:alice" });
  body = await json(res);
  assert.equal(body.people.length, 30);
  assert.deepEqual(body.people[0], { id: P(1), username: "p1", displayName: "First", avatarUrl: null });
  assert.ok(body.nextCursor);

  res = await get(POST, `?tab=vent.hug&cursor=${encodeURIComponent(body.nextCursor)}`, { as: "bearer:alice" });
  body = await json(res);
  assert.deepEqual(body.people.map((p) => p.id), [P(31)]);
  assert.equal(body.nextCursor, null);

  res = await get(POST, "?tab=vent.hug&limit=5", { as: "bearer:bob" });
  assert.equal((await json(res)).people.length, 5);
});
