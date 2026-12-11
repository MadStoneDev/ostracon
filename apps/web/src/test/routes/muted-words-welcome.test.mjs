// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json } from "../helpers.mjs";

const list = await import("../../app/api/muted-words/route.ts");
const one = await import("../../app/api/muted-words/[id]/route.ts");
const welcome = await import("../../app/api/welcome/route.ts");

const WORD = "e0240000-0000-4000-8000-000000000001";
const PAST = "2020-01-01T00:00:00.000Z";

beforeEach(() => {
  seed();
  fake.db.muted_words = [
    { id: WORD, user_id: ALICE, phrase: "election", expires_at: null, created_at: PAST },
    { id: "e0240000-0000-4000-8000-000000000002", user_id: ALICE, phrase: "old news", expires_at: PAST, created_at: PAST },
    { id: "e0240000-0000-4000-8000-000000000003", user_id: BOB, phrase: "bob's word", expires_at: null, created_at: PAST },
  ];
});

test("muted words: need a session", async () => {
  assert.equal((await list.GET(req("GET", "/api/muted-words"))).status, 401);
  assert.equal((await list.POST(req("POST", "/api/muted-words", { body: { phrase: "x" } }))).status, 401);
});

test("muted words: your own, in force; expired ones are cleared", async () => {
  const res = await list.GET(req("GET", "/api/muted-words", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.deepEqual(body.words.map((w) => w.phrase), ["election"]);
  assert.equal(body.words[0].expiresAt, null);
  assert.equal(fake.db.muted_words.filter((w) => w.user_id === ALICE).length, 1);
  assert.equal(fake.db.muted_words.filter((w) => w.user_id === BOB).length, 1);
});

test("muted words: add for 24 hours, 7 days or forever", async () => {
  const before = Date.now();
  let res = await list.POST(req("POST", "/api/muted-words", { as: "bearer:alice", body: { phrase: "  spoilers:   severance ", duration: "day" } }));
  assert.equal(res.status, 201);
  const { word } = await json(res);
  assert.equal(word.phrase, "spoilers: severance");
  const ms = new Date(word.expiresAt).getTime() - before;
  assert.ok(ms > 23.9 * 3600e3 && ms < 24.1 * 3600e3);
  res = await list.POST(req("POST", "/api/muted-words", { as: "bearer:alice", body: { phrase: "hospital" } }));
  assert.equal(res.status, 201);
  assert.equal((await json(res)).word.expiresAt, null);
});

test("muted words: bad input is refused", async () => {
  for (const body of [{ phrase: "" }, { phrase: "?!" }, { phrase: "x".repeat(101) }, { phrase: 3 }, { phrase: "ok", duration: "month" }]) {
    const res = await list.POST(req("POST", "/api/muted-words", { as: "bearer:alice", body }));
    assert.equal(res.status, 400, JSON.stringify(body));
  }
});

test("muted words: unmute your own; someone else's stays", async () => {
  let res = await one.DELETE(req("DELETE", `/api/muted-words/${WORD}`, { as: "bearer:bob" }), params({ id: WORD }));
  assert.equal(res.status, 200);
  assert.ok(fake.db.muted_words.some((w) => w.id === WORD));
  res = await one.DELETE(req("DELETE", `/api/muted-words/${WORD}`, { as: "bearer:alice" }), params({ id: WORD }));
  assert.equal(res.status, 200);
  assert.ok(!fake.db.muted_words.some((w) => w.id === WORD));
  res = await one.DELETE(req("DELETE", "/api/muted-words/nope", { as: "bearer:alice" }), params({ id: "nope" }));
  assert.equal(res.status, 404);
});

test("welcome: suggestions, then marked shown once", async () => {
  fake.rpc.welcome_communities = () => ({ data: [{ id: "c0240000-0000-4000-8000-000000000001", recent_posts: 4 }], error: null });
  fake.rpc.welcome_people = () => ({ data: [{ id: BOB, recent_posts: 2 }], error: null });
  fake.db.communities = [
    { id: "c0240000-0000-4000-8000-000000000001", name: "night-shift", display_name: "Night Shift", avatar_url: null, member_count: 3200, join_type: "open", is_nsfw: false },
  ];
  assert.equal((await welcome.GET(req("GET", "/api/welcome"))).status, 401);
  let res = await welcome.GET(req("GET", "/api/welcome", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.name, "@alice");
  assert.equal(body.welcomed, false);
  assert.deepEqual(body.communities.map((c) => c.displayName), ["Night Shift"]);
  assert.deepEqual(body.people.map((p) => p.username), ["bob"]);

  res = await welcome.POST(req("POST", "/api/welcome", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  const first = fake.db.profile_private.find((p) => p.user_id === ALICE).welcomed_at;
  assert.ok(first);
  await welcome.POST(req("POST", "/api/welcome", { as: "bearer:alice" }));
  assert.equal(fake.db.profile_private.find((p) => p.user_id === ALICE).welcomed_at, first);
  assert.equal((await json(await welcome.GET(req("GET", "/api/welcome", { as: "bearer:alice" })))).welcomed, true);
});
