// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, req, params, json } from "../helpers.mjs";

const route = await import("../../app/api/messages/[id]/reactions/[key]/route.ts");

const MSG = "4e550000-0000-4000-8000-000000000001";
const OTHER = "4e550000-0000-4000-8000-000000000002";

beforeEach(() => {
  seed();
  // Alice and Bob share MSG's conversation; nobody can react to OTHER.
  fake.rpc.can_react_to_message = ({ p_message_id }, uid) => ({
    data: p_message_id === MSG && (uid === ALICE || uid === BOB || uid === SAM),
    error: null,
  });
  fake.db.message_reactions = [];
});

const put = (id, key, opts) => route.PUT(req("PUT", `/api/messages/${id}/reactions/${key}`, opts), params({ id, key }));
const del = (id, key, opts) => route.DELETE(req("DELETE", `/api/messages/${id}/reactions/${key}`, opts), params({ id, key }));

test("signed out: 401", async () => {
  assert.equal((await put(MSG, "hug", {})).status, 401);
  assert.equal((await del(MSG, "hug", {})).status, 401);
});

test("add, add again, then remove: the row stays, emptied (never deleted)", async () => {
  fake.db.message_reactions.push({ message_id: MSG, user_id: BOB, emojis: ["hug"], removed_at: null });

  let res = await put(MSG, "hug", { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { reactions: [{ key: "hug", count: 2, mine: true }] });

  res = await put(MSG, "hug", { as: "bearer:alice" });
  assert.deepEqual(await json(res), { reactions: [{ key: "hug", count: 2, mine: true }] });

  res = await del(MSG, "hug", { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { reactions: [{ key: "hug", count: 1, mine: false }] });
  const mine = fake.db.message_reactions.filter((r) => r.user_id === ALICE);
  assert.equal(mine.length, 1, "the row is kept");
  assert.deepEqual(mine[0].emojis, [], "and emptied, which the database marks removed");

  // Reacting again reuses the same row.
  await put(MSG, "same", { as: "bearer:alice" });
  assert.equal(fake.db.message_reactions.filter((r) => r.user_id === ALICE).length, 1);
});

test("removed rows don't count", async () => {
  fake.db.message_reactions.push({ message_id: MSG, user_id: BOB, emojis: [], removed_at: "2026-12-09T00:00:00Z" });
  const res = await put(MSG, "heard", { as: "bearer:alice" });
  assert.deepEqual(await json(res), { reactions: [{ key: "heard", count: 1, mine: true }] });
});

test("removing a reaction you don't have changes nothing", async () => {
  const res = await del(MSG, "hug", { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { reactions: [] });
  assert.deepEqual(fake.db.message_reactions, []);
});

test("not a member, unknown keys, bad ids and suspended accounts", async () => {
  assert.equal((await put(OTHER, "hug", { as: "bearer:alice" })).status, 404);
  assert.equal((await del(OTHER, "hug", { as: "bearer:alice" })).status, 404);
  assert.equal((await put(MSG, "vent.hug", { as: "bearer:alice" })).status, 400);
  assert.equal((await put(MSG, "❤️", { as: "bearer:alice" })).status, 400);
  assert.equal((await put("not-a-uuid", "hug", { as: "bearer:alice" })).status, 404);
  assert.equal((await put(MSG, "hug", { as: "bearer:sam" })).status, 403);
  assert.deepEqual(fake.db.message_reactions, []);
});
