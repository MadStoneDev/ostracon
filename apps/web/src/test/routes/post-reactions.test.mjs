// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json } from "../helpers.mjs";

import { isReactionAllowed } from "@ostracon/shared/reactions";

const reaction = await import("../../app/api/posts/[id]/reaction/route.ts");
const people = await import("../../app/api/posts/[id]/people/route.ts");

const POST = "f0180000-0000-4000-8000-000000000001";
const T = (n) => `2026-12-10T00:00:${String(n).padStart(2, "0")}+00:00`;
const P = (n) => `e0180000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

/** One row per person and post, as the database keeps it (migration 019). */
let rows;
/** Whether POST is marked sensitive (F.32). */
let sensitive;

beforeEach(() => {
  seed();
  rows = [];
  sensitive = false;
  fake.db.fragments = [{ id: POST, user_id: ALICE, is_draft: false, deleted_at: null }];
  // As migration 029: the total, the top four (most used first) and yours.
  fake.rpc.fragment_reaction_summaries = ({ p_fragment_ids }, uid) => ({
    data: p_fragment_ids
      .filter((id) => id === POST)
      .map((id) => {
        const counts = {};
        for (const r of rows) counts[r.key] = (counts[r.key] ?? 0) + 1;
        return {
          fragment_id: id,
          is_sensitive: sensitive,
          total: rows.length,
          top: Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([key, count]) => ({ key, count })),
          viewer_reaction: rows.find((r) => r.user === uid)?.key ?? null,
        };
      }),
    error: null,
  });
  // As migration 033: sets it and returns the new counts, or refuses.
  fake.rpc.react_to_fragment = ({ p_fragment_id, p_reaction }, uid) => {
    if (p_fragment_id !== POST) return { data: null, error: { code: "P0002", message: "not found" } };
    if (sensitive && p_reaction && !isReactionAllowed(p_reaction, { isSensitive: true })) {
      return { data: null, error: { code: "22023", message: "not on this post" } };
    }
    const previous = rows.find((r) => r.user === uid)?.key ?? null;
    rows = rows.filter((r) => r.user !== uid);
    if (p_reaction) rows.push({ user: uid, key: p_reaction });
    const [row] = fake.rpc.fragment_reaction_summaries({ p_fragment_ids: [POST] }, uid).data;
    return { data: [{ previous, ...row }], error: null };
  };
  // 31 people hugged; P(1) is the newest.
  const huggers = Array.from({ length: 31 }, (_, i) => ({
    user_id: P(i + 1),
    username: `p${i + 1}`,
    display_name: i === 0 ? "First" : null,
    avatar_url: null,
    at: T(59 - i),
    reaction_key: "hug",
  }));
  fake.rpc.fragment_people_counts = ({ p_fragment_id }) => ({
    data: p_fragment_id === POST ? { comments: 2, reposts: 1, reactions: 37, fire: 3, hug: 31, cry: 3 } : null,
    error: null,
  });
  fake.rpc.fragment_people = ({ p_tab, p_before_at, p_before_user, p_limit }) => {
    const list = p_tab === "hug" || p_tab === "reactions" ? huggers : [];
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
  let res = await put({ reaction: "joy" }, { as: "bearer:bob" });
  assert.equal(res.status, 200);
  res = await put({ reaction: "hug" }, { as: "bearer:bob" });
  const body = await json(res);
  assert.deepEqual(body.reactions, { total: 1, top: [{ key: "hug", count: 1 }], viewerReaction: "hug" });
  res = await del({ as: "bearer:bob" });
  assert.deepEqual((await json(res)).reactions, { total: 0, top: [], viewerReaction: null });
  assert.deepEqual(rows, []);
});

test("reaction: the payload has the total, the top four by count and yours", async () => {
  rows = [
    { user: "u1", key: "fire" }, { user: "u2", key: "fire" }, { user: "u3", key: "fire" },
    { user: "u4", key: "hug" }, { user: "u5", key: "hug" },
    { user: "u6", key: "joy" }, { user: "u7", key: "cry" }, { user: "u8", key: "eyes" },
  ];
  const body = await json(await put({ reaction: "hug" }, { as: "bearer:bob" }));
  assert.equal(body.reactions.total, 9);
  assert.equal(body.reactions.viewerReaction, "hug");
  assert.equal(body.reactions.top.length, 4);
  // Most used first; ties in picker order (Support before Wow).
  assert.deepEqual(body.reactions.top.slice(0, 2), [{ key: "hug", count: 3 }, { key: "fire", count: 3 }]);
});

test("reaction: unknown keys (old sets, raw emoji) are refused before the database", async () => {
  for (const reaction of ["vent.hug", "after_dark.hot", "🫂", "nope"]) {
    assert.equal((await put({ reaction }, { as: "bearer:bob" })).status, 400, reaction);
  }
  assert.equal(fake.rpcCalls.filter((c) => c.name === "react_to_fragment").length, 0);
});

test("reaction: a sensitive post takes Support and Relate only", async () => {
  sensitive = true;
  for (const reaction of ["joy", "angry", "fire", "thumbs_up"]) {
    const res = await put({ reaction }, { as: "bearer:bob" });
    assert.equal(res.status, 400, reaction);
    assert.equal((await json(res)).error, "That reaction isn't available on this post");
  }
  assert.deepEqual(rows, []);
  assert.equal((await put({ reaction: "hug" }, { as: "bearer:bob" })).status, 200);
  assert.equal((await put({ reaction: "smiling_tear" }, { as: "bearer:bob" })).status, 200);
  assert.deepEqual(rows, [{ user: BOB, key: "smiling_tear" }]);
});

test("reaction: the database refusing a key (22023) is a 400", async () => {
  fake.rpc.react_to_fragment = () => ({ data: null, error: { code: "22023", message: "no" } });
  const res = await put({ reaction: "hug" }, { as: "bearer:bob" });
  assert.equal(res.status, 400);
});

test("F.36: the counts come from the save itself, not from another read", async () => {
  rows = [{ user: "u1", key: "fire" }];
  fake.failRpc = "fragment_reaction_summaries";
  const res = await put({ reaction: "hug" }, { as: "bearer:bob" });
  assert.equal(res.status, 200);
  assert.deepEqual((await json(res)).reactions.viewerReaction, "hug");
  // No counts back: an error, never old ones as a success.
  fake.rpc.react_to_fragment = () => ({ data: [], error: null });
  assert.equal((await put({ reaction: "joy" }, { as: "bearer:bob" })).status, 500);
  // A read that failed isn't "not found".
  assert.equal((await reaction.GET(req("GET", `/api/posts/${POST}/reaction`, { as: "bearer:bob" }), params({ id: POST }))).status, 500);
});

test("F.36: the author hears about a change, not about the same reaction again", async () => {
  const notified = () => fake.rpcCalls.filter((c) => c.name === "create_notification").length;
  await put({ reaction: "hug" }, { as: "bearer:bob" });
  assert.equal(notified(), 1);
  await put({ reaction: "hug" }, { as: "bearer:bob" });
  assert.equal(notified(), 1);
  await put({ reaction: "cry" }, { as: "bearer:bob" });
  assert.equal(notified(), 2);
});

test("people: signed out 401; unknown post 404; bad tab or cursor 400", async () => {
  assert.equal((await get(POST, "", {})).status, 401);
  assert.equal((await get("nope", "", { as: "bearer:alice" })).status, 404);
  assert.equal((await get("f0180000-0000-4000-8000-0000000000ff", "", { as: "bearer:alice" })).status, 404);
  assert.equal((await get(POST, "?tab=vent.hug", { as: "bearer:alice" })).status, 400);
  assert.equal((await get(POST, "?tab=hug&cursor=junk", { as: "bearer:alice" })).status, 400);
});

test("people: All, then by reaction key (most used first), then Comments and Reposts", async () => {
  let res = await get(POST, "", { as: "bearer:alice" });
  assert.equal(res.status, 200);
  let body = await json(res);
  assert.equal(body.tab, "comments");
  assert.deepEqual(body.tabs.map((t) => [t.key, t.label, t.emoji, t.count]), [
    ["reactions", "All", null, 37],
    ["hug", "Hug", "🫂", 31],
    ["cry", "Crying", "😢", 3], // ties: picker order (Relate before Wow)
    ["fire", "Fire", "🔥", 3],
    ["comments", "Comments", null, 2],
    ["reposts", "Reposts", null, 1],
  ]);
  assert.deepEqual(body.people, []);
  assert.equal(body.nextCursor, null);

  res = await get(POST, "?tab=hug", { as: "bearer:alice" });
  body = await json(res);
  assert.equal(body.people.length, 30);
  assert.deepEqual(body.people[0], { id: P(1), username: "p1", displayName: "First", avatarUrl: null, reaction: "hug" });
  assert.ok(body.nextCursor);

  res = await get(POST, `?tab=hug&cursor=${encodeURIComponent(body.nextCursor)}`, { as: "bearer:alice" });
  body = await json(res);
  assert.deepEqual(body.people.map((p) => p.id), [P(31)]);
  assert.equal(body.nextCursor, null);

  // All: everyone who reacted, each with their reaction.
  res = await get(POST, "?tab=reactions", { as: "bearer:alice" });
  body = await json(res);
  assert.equal(body.tab, "reactions");
  assert.equal(body.people[0].reaction, "hug");

  res = await get(POST, "?tab=hug&limit=5", { as: "bearer:bob" });
  assert.equal((await json(res)).people.length, 5);

  // A reaction nobody (counted) left: its tab is there, empty.
  res = await get(POST, "?tab=joy", { as: "bearer:alice" });
  body = await json(res);
  assert.deepEqual(body.people, []);
  assert.deepEqual(body.tabs.find((t) => t.key === "joy"), { key: "joy", label: "Tears of joy", emoji: "😂", count: 0 });
});
