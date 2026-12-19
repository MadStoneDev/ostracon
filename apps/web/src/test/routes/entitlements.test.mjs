// Run with: npm test
// F.10: GET /api/me/entitlements, and scheduled posts as an Ostracon+ perk
// (refused by the server for everyone else, web and API alike).
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, req, json } from "../helpers.mjs";

const ent = await import("../../app/api/me/entitlements/route.ts");
const posts = await import("../../app/api/posts/route.ts");
const postById = await import("../../app/api/posts/[id]/route.ts");

const later = () => new Date(Date.now() + 3 * 864e5).toISOString();
const supporter = (id, over = {}) => ({
  id: `sub-${id}`,
  profile_id: id,
  status: "active",
  current_period_end: new Date(Date.now() + 20 * 864e5).toISOString(),
  ...over,
});
const create = (body, opts = { as: "bearer:alice" }) => posts.POST(req("POST", "/api/posts", { body, ...opts }));

beforeEach(() => {
  seed();
  fake.db.subscriptions = [];
  fake.db.fragments = [];
  fake.db.tags = [];
});

test("entitlements: signed out 401; not a supporter: no perks", async () => {
  assert.equal((await ent.GET(req("GET", "/api/me/entitlements"))).status, 401);
  const res = await ent.GET(req("GET", "/api/me/entitlements", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { plus: false, features: [] });
  assert.equal(res.headers.get("cache-control"), "private, no-store");
});

test("entitlements: a supporter (active or past due, period not over) gets every perk", async () => {
  fake.db.subscriptions = [supporter(ALICE), supporter(BOB, { status: "past_due" })];
  assert.deepEqual(await json(await ent.GET(req("GET", "/api/me/entitlements", { as: "bearer:alice" }))), {
    plus: true,
    features: ["schedule", "stats", "colours", "pins", "collections", "reader"],
  });
  assert.equal((await json(await ent.GET(req("GET", "/api/me/entitlements", { as: "bearer:bob" })))).plus, true);
});

test("entitlements: a lapsed or cancelled subscription isn't support; nor is someone else's", async () => {
  fake.db.subscriptions = [
    supporter(ALICE, { current_period_end: new Date(Date.now() - 864e5).toISOString() }),
    supporter(ALICE, { status: "cancelled" }),
    supporter(BOB),
  ];
  assert.equal((await json(await ent.GET(req("GET", "/api/me/entitlements", { as: "bearer:alice" })))).plus, false);
});

test("scheduling: refused for non-supporters with 403 plus_required (API)", async () => {
  const res = await create({ content: "<p>later</p>", scheduledFor: later() });
  assert.equal(res.status, 403);
  assert.deepEqual(await json(res), { error: "Scheduling posts is an Ostracon+ perk.", code: "plus_required" });
  assert.deepEqual(fake.db.fragments, []);
});

test("scheduling: refused on the web's cookie too (same service as the server action)", async () => {
  cookieAs(ALICE);
  const res = await create({ content: "<p>later</p>", scheduledFor: later() }, {});
  assert.equal((await json(res)).code, "plus_required");
});

test("scheduling: a supporter can schedule; anyone can post now or save a draft", async () => {
  // Not a supporter: posting now, a past time, or a draft with a time are fine.
  assert.equal((await create({ content: "<p>now</p>" })).status, 201);
  assert.equal((await create({ content: "<p>past</p>", scheduledFor: new Date(Date.now() - 6e4).toISOString() })).status, 201);
  assert.equal((await create({ content: "<p>draft</p>", isDraft: true, scheduledFor: later() })).status, 201);

  fake.db.subscriptions = [supporter(ALICE)];
  const at = later();
  const res = await create({ content: "<p>later</p>", scheduledFor: at });
  assert.equal(res.status, 201);
  const { id } = await json(res);
  assert.equal(fake.db.fragments.find((f) => f.id === id).scheduled_for, at);
});

test("scheduling: editing a post keeps its time after support lapses, but can't move it", async () => {
  fake.db.subscriptions = [supporter(ALICE)];
  const at = later();
  const { id } = await json(await create({ content: "<p>later</p>", scheduledFor: at }));
  fake.db.subscriptions = [];

  const patch = (body) => postById.PATCH(req("PATCH", `/api/posts/${id}`, { as: "bearer:alice", body }), { params: Promise.resolve({ id }) });
  assert.equal((await patch({ content: "<p>fixed a typo</p>", scheduledFor: at })).status, 200);
  const moved = await patch({ content: "<p>later still</p>", scheduledFor: new Date(Date.now() + 9 * 864e5).toISOString() });
  assert.equal(moved.status, 403);
  assert.equal((await json(moved)).code, "plus_required");
});

test("Ostracon+ isn't on sale before Phase G: checkout refuses (F.31)", async () => {
  const checkout = await import("../../app/api/stripe/checkout/route.ts");
  const res = await checkout.POST(req("POST", "/api/stripe/checkout", { as: "bearer:alice", body: { priceId: "price_x" } }));
  assert.equal(res.status, 403);
  assert.deepEqual(await json(res), { error: "Ostracon+ is coming.", code: "not_on_sale" });
});
