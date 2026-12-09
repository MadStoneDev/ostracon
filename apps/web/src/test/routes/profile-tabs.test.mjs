// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, req, json } from "../helpers.mjs";

const drafts = await import("../../app/api/me/drafts/route.ts");
const draft = await import("../../app/api/me/drafts/[id]/route.ts");
const reacted = await import("../../app/api/me/reacted/route.ts");

const D1 = "d1000000-0000-4000-8000-000000000001";
const D2 = "d1000000-0000-4000-8000-000000000002";
const LIVE = "d1000000-0000-4000-8000-000000000003";
const BOBS = "d1000000-0000-4000-8000-000000000004";
const STORY = "57000000-0000-4000-8000-000000000001";

const params = (id) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  seed();
  fake.db.stories = [{ id: STORY, user_id: ALICE, title: "Salt Letters" }];
  fake.db.fragments_tags = [];
  fake.db.fragments = [
    { id: D1, user_id: ALICE, title: "Night one", content: "<p>Lost one <b>tonight</b>.</p><p>Drove home.</p>", is_draft: true, deleted_at: null, story_id: null, series_slug: null, series_title: null, community_id: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z", comments_open: true, reactions_open: true, is_nsfw: false, is_anonymous: false, visibility: "public", content_warning: null, series_position: null },
    { id: D2, user_id: ALICE, title: "Chapter 3", content: "<p>The lighthouse.</p>", is_draft: true, deleted_at: null, story_id: STORY, series_slug: null, series_title: null, community_id: null, created_at: "2026-12-03T00:00:00Z", updated_at: "2026-12-03T00:00:00Z" },
    { id: LIVE, user_id: ALICE, title: null, content: "<p>published</p>", is_draft: false, deleted_at: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" },
    { id: BOBS, user_id: BOB, title: null, content: "<p>bob's draft</p>", is_draft: true, deleted_at: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" },
  ];
});

test("signed out: 401 for every list", async () => {
  assert.equal((await drafts.GET(req("GET", "/api/me/drafts"))).status, 401);
  assert.equal((await draft.GET(req("GET", `/api/me/drafts/${D1}`), params(D1))).status, 401);
  assert.equal((await draft.DELETE(req("DELETE", `/api/me/drafts/${D1}`), params(D1))).status, 401);
  assert.equal((await reacted.GET(req("GET", "/api/me/reacted"))).status, 401);
});

test("suspended: 403", async () => {
  assert.equal((await drafts.GET(req("GET", "/api/me/drafts", { as: "bearer:sam" }))).status, 403);
  assert.equal((await reacted.GET(req("GET", "/api/me/reacted", { as: "bearer:sam" }))).status, 403);
});

test("drafts: your own drafts only, with kind, story and a plain excerpt", async () => {
  const res = await drafts.GET(req("GET", "/api/me/drafts", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const body = await json(res);
  const byId = Object.fromEntries(body.drafts.map((d) => [d.id, d]));
  assert.deepEqual(Object.keys(byId).sort(), [D1, D2]);
  assert.equal(byId[D1].kind, "post");
  assert.equal(byId[D1].excerpt, "Lost one tonight. Drove home.");
  assert.equal(byId[D2].kind, "chapter");
  assert.equal(byId[D2].storyTitle, "Salt Letters");
  assert.equal(body.nextCursor, null);

  cookieAs(BOB);
  const bobs = await json(await drafts.GET(req("GET", "/api/me/drafts")));
  assert.deepEqual(bobs.drafts.map((d) => d.id), [BOBS]);
});

test("one draft: yours only, and only while it's a draft", async () => {
  let res = await draft.GET(req("GET", `/api/me/drafts/${D1}`, { as: "bearer:alice" }), params(D1));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.draft.content, "<p>Lost one <b>tonight</b>.</p><p>Drove home.</p>");
  assert.equal(body.draft.visibility, "public");
  // Someone else's draft, a published post, junk.
  for (const id of [BOBS, LIVE, "nope"]) {
    res = await draft.GET(req("GET", `/api/me/drafts/${id}`, { as: "bearer:alice" }), params(id));
    assert.equal(res.status, 404, id);
  }
});

test("deleting a draft removes it; someone else's or a published post is refused", async () => {
  let res = await draft.DELETE(req("DELETE", `/api/me/drafts/${BOBS}`, { as: "bearer:alice" }), params(BOBS));
  assert.equal(res.status, 404);
  res = await draft.DELETE(req("DELETE", `/api/me/drafts/${LIVE}`, { as: "bearer:alice" }), params(LIVE));
  assert.equal(res.status, 404);
  res = await draft.DELETE(req("DELETE", `/api/me/drafts/${D1}`, { as: "bearer:alice" }), params(D1));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { deleted: true });
  assert.ok(!fake.db.fragments.some((f) => f.id === D1));
  assert.ok(fake.db.fragments.some((f) => f.id === BOBS));
});

test("reacted: newest reaction first from my_reacted_posts, as the caller, with a cursor", async () => {
  const rows = [
    { fragment_id: LIVE, reaction_key: "vent.hug", reacted_at: "2026-12-09T10:00:00.123456+00:00" },
    { fragment_id: D1, reaction_key: "vent.heard", reacted_at: "2026-12-08T10:00:00+00:00" },
    { fragment_id: D2, reaction_key: "vent.same", reacted_at: "2026-12-07T10:00:00+00:00" },
  ];
  fake.rpc.my_reacted_posts = (args) => ({ data: rows.slice(0, args.p_limit), error: null });
  let res = await reacted.GET(req("GET", "/api/me/reacted?limit=2", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.deepEqual(body.items.map((i) => i.postId), [LIVE, D1]);
  assert.equal(body.items[0].reaction, "vent.hug");
  assert.equal(body.nextCursor, `2026-12-08T10:00:00+00:00_${D1}`);
  const call = fake.rpcCalls.find((c) => c.name === "my_reacted_posts");
  assert.equal(call.uid, ALICE);
  assert.equal(call.args.p_limit, 3);
  assert.equal(call.args.p_before_at, null);

  // The next page passes the cursor through (a "+" sent unencoded comes back).
  fake.rpcCalls = [];
  res = await reacted.GET(req("GET", `/api/me/reacted?limit=2&cursor=2026-12-08T10:00:00+00:00_${D1}`, { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  const next = fake.rpcCalls.find((c) => c.name === "my_reacted_posts");
  assert.equal(next.args.p_before_at, "2026-12-08T10:00:00+00:00");
  assert.equal(next.args.p_before_id, D1);
});
