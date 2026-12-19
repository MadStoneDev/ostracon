// Run with: npm test
// G.1: every Ostracon+ perk is checked on the server: refused without it
// (403 plus_required), and what happens when it ends. Nothing is deleted.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, req, params, json, cookieAs } from "../helpers.mjs";

const pin = await import("../../app/api/posts/[id]/pin/route.ts");
const pinned = await import("../../app/api/users/[id]/pinned/route.ts");
const collections = await import("../../app/api/me/collections/route.ts");
const collection = await import("../../app/api/me/collections/[id]/route.ts");
const inCollection = await import("../../app/api/me/collections/[id]/posts/[postId]/route.ts");
const stats = await import("../../app/api/stories/[id]/stats/route.ts");
const style = await import("../../app/api/me/reader-style/route.ts");
const profile = await import("../../app/api/profile/route.ts");

const id = (n) => `0f350000-0000-4000-8000-00000000000${n}`;
const STORY = "5f350000-0000-4000-8000-000000000001";
const plus = (who, over = {}) => ({ id: `s-${who}`, profile_id: who, status: "active", current_period_end: null, ...over });
const ended = () => (fake.db.subscriptions = [plus(ALICE, { current_period_end: new Date(Date.now() - 1e3).toISOString() })]);
const post = (n, over = {}) => ({
  id: id(n), user_id: ALICE, title: `T${n}`, content: "<p>x</p>", visibility: "public", is_draft: false, is_anonymous: false,
  deleted_at: null, published_at: new Date().toISOString(), revision: 1, ...over,
});
const A = "bearer:alice";

async function refused(res, what) {
  assert.equal(res.status, 403, what);
  assert.equal((await json(res)).code, "plus_required", what);
}

beforeEach(() => {
  seed();
  fake.db.subscriptions = [plus(ALICE)];
  fake.db.fragments = [1, 2, 3, 4].map((n) => post(n)).concat([
    post(5, { visibility: "followers" }), post(6, { is_draft: true }), post(7, { user_id: BOB }), post(8, { is_anonymous: true }),
  ]);
  for (const t of ["pinned_posts", "saved_fragments", "saved_collections", "saved_collection_items"]) fake.db[t] = [];
  fake.db.stories = [{ id: STORY, user_id: ALICE, title: "S" }];
});

const setPin = (n, method = "PUT", as = A) => pin[method](req(method, `/api/posts/${id(n)}/pin`, { as }), params({ id: id(n) }));
const pinsOf = async (who, as = "bearer:bob") => (await json(await pinned.GET(req("GET", `/api/users/${who}/pinned`, { as }), params({ id: who })))).postIds;

test("pins: up to 3 of your own public posts, for supporters", async () => {
  for (const n of [1, 2, 3]) assert.deepEqual(await json(await setPin(n)), { pinned: true });
  assert.equal((await setPin(1)).status, 200, "again is fine");
  const full = await setPin(4);
  assert.deepEqual([full.status, (await json(full)).code], [409, "pins_full"]);
  for (const n of [5, 6, 7, 8]) assert.equal((await setPin(n)).status, 403, `post ${n}`);
  assert.deepEqual((await pinsOf(ALICE)).sort(), [id(1), id(2), id(3)]);
  await refused(await setPin(7, "PUT", "bearer:bob"), "not a supporter");
  assert.equal((await setPin(1, "PUT", null)).status, 401);
});

test("pins: gone from the profile when Ostracon+ ends, kept for if it's back; unpinning is always fine", async () => {
  await setPin(1);
  await setPin(2);
  ended();
  assert.deepEqual(await pinsOf(ALICE), []);
  await refused(await setPin(3), "a new pin");
  assert.equal((await setPin(1, "DELETE")).status, 200);
  fake.db.subscriptions = [plus(ALICE)];
  assert.deepEqual(await pinsOf(ALICE), [id(2)]);
});

const create = (name, as = A) => collections.POST(req("POST", "/api/me/collections", { as, body: { name } }));
const list = async (as = A, query = "") => json(await collections.GET(req("GET", `/api/me/collections${query}`, { as })));
const one = (method, cid, opts = {}) => collection[method](req(method, `/api/me/collections/${cid}`, { as: A, ...opts }), params({ id: cid }));
const put = (cid, n, method = "PUT", as = A) =>
  inCollection[method](req(method, `/api/me/collections/${cid}/posts/${id(n)}`, { as }), params({ id: cid, postId: id(n) }));

test("collections: make, fill, rename, empty and delete; adding saves the post", async () => {
  const made = await create("  Rainy   days ");
  assert.equal(made.status, 201);
  const { id: cid, name } = await json(made);
  assert.equal(name, "Rainy days");
  assert.equal((await create("Rainy days")).status, 409);
  assert.equal((await create("   ")).status, 400);

  assert.equal((await put(cid, 7)).status, 200);
  assert.equal((await put(cid, 7)).status, 200, "again is fine");
  assert.deepEqual(fake.db.saved_fragments.map((s) => [s.user_id, s.fragment_id]), [[ALICE, id(7)]]);
  const got = await list(A, `?post=${id(7)}`);
  assert.equal(got.readOnly, false);
  assert.deepEqual(got.containing, [cid]);
  assert.deepEqual(got.collections.map((c) => c.name), ["Rainy days"]);

  assert.equal((await one("PATCH", cid, { body: { name: "Sunny" } })).status, 200);
  assert.equal((await put(cid, 7, "DELETE")).status, 200);
  assert.deepEqual([fake.db.saved_collection_items.length, fake.db.saved_fragments.length], [0, 1], "it stays saved");
  assert.equal((await one("DELETE", cid)).status, 200);
  assert.equal((await one("DELETE", cid)).status, 404);
});

test("collections: nobody else can see or change yours", async () => {
  fake.db.subscriptions.push(plus(BOB));
  const { id: cid } = await json(await create("Mine"));
  const bob = "bearer:bob";
  assert.deepEqual((await list(bob)).collections, []);
  assert.equal((await one("GET", cid, { as: bob })).status, 404);
  assert.equal((await one("PATCH", cid, { as: bob, body: { name: "x" } })).status, 404);
  assert.equal((await one("DELETE", cid, { as: bob })).status, 404);
  assert.equal((await put(cid, 7, "PUT", bob)).status, 404);
  assert.equal(fake.db.saved_collections[0].name, "Mine");
});

test("collections: read-only when Ostracon+ ends, with everything still there", async () => {
  const { id: cid } = await json(await create("Keep"));
  await put(cid, 7);
  ended();
  const got = await list();
  assert.equal(got.readOnly, true);
  assert.equal(got.collections.length, 1);
  const opened = await one("GET", cid);
  assert.equal(opened.status, 200);
  assert.equal((await json(opened)).readOnly, true);
  await refused(await create("New"), "create");
  await refused(await one("PATCH", cid, { body: { name: "x" } }), "rename");
  await refused(await one("DELETE", cid), "delete");
  await refused(await put(cid, 1), "add");
  await refused(await put(cid, 7, "DELETE"), "remove");
  assert.deepEqual([fake.db.saved_collections.length, fake.db.saved_collection_items.length], [1, 1]);
});

const getStats = (as) => stats.GET(req("GET", `/api/stories/${STORY}/stats`, { as }), params({ id: STORY }));

test("story stats: the author's alone, and only with Ostracon+", async () => {
  const res = await getStats(A);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await json(res), { readers: 6, followers: null, finished: null, completion: null, chapters: [] });
  fake.db.subscriptions.push(plus(BOB));
  assert.equal((await getStats("bearer:bob")).status, 404, "someone else's story");
  ended();
  fake.rpcCalls.length = 0;
  await refused(await getStats(A), "lapsed");
  assert.equal(fake.rpcCalls.filter((c) => c.name === "story_stats").length, 0, "nothing is even counted");
});

const getStyle = async () => json(await style.GET(req("GET", "/api/me/reader-style", { as: A })));
const putStyle = (body) => style.PUT(req("PUT", "/api/me/reader-style", { as: A, body }));

test("reader style: supporters choose; everyone else gets the default", async () => {
  assert.deepEqual(await getStyle(), { theme: "paper", font: "newsreader", allowed: true });
  assert.equal((await putStyle({ theme: "sepia" })).status, 200);
  assert.equal((await putStyle({ font: "literata" })).status, 200);
  assert.deepEqual(await getStyle(), { theme: "sepia", font: "literata", allowed: true });
  for (const bad of [{}, { theme: "neon" }, { font: 3 }]) assert.equal((await putStyle(bad)).status, 400);
  ended();
  assert.deepEqual(await getStyle(), { theme: "paper", font: "newsreader", allowed: false });
  await refused(await putStyle({ theme: "dusk" }), "lapsed");
});

test("profile colour: saved for supporters; clearing it is always fine", async () => {
  const save = (profileColour) => profile.PATCH(req("PATCH", "/api/profile", { as: A, body: { profileColour } }));
  const stored = () => fake.db.profiles.find((p) => p.id === ALICE).profile_colour ?? null;
  assert.equal((await save("dusk")).status, 200);
  assert.equal(stored(), "dusk");
  assert.equal((await save("neon")).status, 400);
  ended();
  await refused(await save("coral"), "lapsed");
  assert.equal(stored(), "dusk");
  assert.equal((await save("")).status, 200);
  assert.equal(stored(), null);
});

// ------------------------------------------------------------------- staff

const { grantPlus, removePlus, unscheduleUserPosts } = await import("../../actions/admin-actions.ts");
const staff = (over) => {
  Object.assign(fake.db.profiles.find((p) => p.id === BOB), over);
  cookieAs(BOB);
};
const log = () => (fake.db.moderation_audit_log ?? []).map((l) => [l.actor_id, l.action, l.target_id, l.reason]);

test("admins grant Ostracon+ with or without an end, and remove it; both are logged", async () => {
  staff({ is_admin: true });
  fake.db.subscriptions = [];
  assert.equal((await grantPlus(ALICE, "2020-01-01")).success, false, "an end in the past");
  assert.equal((await grantPlus(ALICE, "soon")).success, false);
  assert.equal((await grantPlus("nobody", null)).success, false);
  const until = new Date(Date.now() + 864e5).toISOString();
  assert.deepEqual(await grantPlus(ALICE, until, "beta tester"), { success: true });
  assert.equal(fake.db.subscriptions[0].current_period_end, until);
  assert.equal((await setPin(1)).status, 200, "the perks work at once");
  assert.deepEqual(await removePlus(ALICE, "done"), { success: true });
  await refused(await setPin(2), "removed");
  assert.equal((await removePlus(ALICE)).success, false, "nothing left to remove");
  assert.deepEqual(log(), [[BOB, "plus.grant", ALICE, "beta tester"], [BOB, "plus.remove", ALICE, "done"]]);
});

test("moderators can't grant or remove it", async () => {
  staff({ is_admin: false, is_moderator: true });
  assert.deepEqual(await grantPlus(ALICE, null), { success: false, error: "Admins only" });
  assert.deepEqual(await removePlus(ALICE), { success: false, error: "Admins only" });
  assert.deepEqual(log(), []);
});

test("staff move a suspended writer's scheduled posts to drafts", async () => {
  staff({ is_moderator: true });
  fake.db.fragments = [post(1, { user_id: SAM, is_draft: true, published_at: null, scheduled_for: new Date(Date.now() - 1e3).toISOString() })];
  assert.deepEqual(await unscheduleUserPosts(SAM, "spam"), { success: true, moved: 1 });
  assert.deepEqual([fake.db.fragments[0].scheduled_for, fake.db.fragments[0].is_draft], [null, true]);
  assert.equal((await unscheduleUserPosts(SAM)).success, false, "nothing left");
  assert.equal((await unscheduleUserPosts(BOB)).success, false, "not your own");
});
