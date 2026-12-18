// Run with: npm test. F.28: appeals and threads from the app.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, BANNED, SAM, fake, seed, req, params, json } from "../helpers.mjs";

const list = await import("../../app/api/appeals/route.ts");
const one = await import("../../app/api/appeals/[type]/[id]/route.ts");
const thread = await import("../../app/api/users/[id]/series/[slug]/route.ts");
const follow = await import("../../app/api/users/[id]/series/[slug]/follow/route.ts");

const P = "f1f1f1f1-0000-4000-8000-000000000001";
const ANON_P = "f1f1f1f1-0000-4000-8000-000000000002";
const FR = "e1e1e1e1-0000-4000-8000-000000000001";
const FR_ANON = "e1e1e1e1-0000-4000-8000-000000000002";
const UR = "e1e1e1e1-0000-4000-8000-000000000003";
const UR_BOB = "e1e1e1e1-0000-4000-8000-000000000004";
const reason = "I think this was a mistake; please look at it again.";

beforeEach(() => {
  seed();
  fake.db.fragments = [
    { id: P, user_id: BANNED, title: "Hard week", series_slug: null },
    { id: ANON_P, user_id: "00000000-0000-4000-a000-00000000a404", title: null },
  ];
  fake.db.fragment_authors = [{ fragment_id: ANON_P, user_id: BANNED }];
  fake.db.fragment_flag_resolutions = [
    { id: FR, fragment_id: P, status: "resolved", resolution: "Removed for spam", resolved_at: "2026-12-01T00:00:00Z" },
    { id: FR_ANON, fragment_id: ANON_P, status: "resolved", action_taken: "hidden", resolved_at: "2026-12-03T00:00:00Z" },
  ];
  fake.db.user_report_resolutions = [
    { id: UR, reported_user_id: BANNED, status: "resolved", resolution: "Banned", resolved_at: "2026-12-02T00:00:00Z" },
    { id: UR_BOB, reported_user_id: BOB, status: "resolved", resolution: "Warned", resolved_at: "2026-12-02T00:00:00Z" },
  ];
  fake.db.flag_appeals = [];
  fake.db.report_appeals = [];
});

// ---------------------------------------------------------------------------
// Appeals
// ---------------------------------------------------------------------------

test("appeals: signed out 401; a banned account sees its decisions, anonymous posts included, newest first", async () => {
  assert.equal((await list.GET(req("GET", "/api/appeals"))).status, 401);
  const res = await list.GET(req("GET", "/api/appeals", { as: "bearer:ban" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.accountStatus, "banned");
  assert.deepEqual(body.decisions.map((d) => [d.type, d.id]), [["flag", FR_ANON], ["report", UR], ["flag", FR]]);
  assert.equal(body.decisions[2].label, 'Decision on your post "Hard week"');
  assert.equal(body.decisions[0].detail, "hidden");
  assert.equal(body.decisions[0].status, "resolved");
});

test("appeals: one decision, then appeal it once (suspended accounts too)", async () => {
  let res = await one.GET(req("GET", `/api/appeals/report/${UR}`, { as: "bearer:ban" }), params({ type: "report", id: UR }));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), {
    type: "report",
    id: UR,
    context: "User report resolution",
    decision: "Banned",
    resolvedAt: "2026-12-02T00:00:00Z",
    appeal: null,
  });
  res = await one.POST(req("POST", `/api/appeals/report/${UR}`, { as: "bearer:ban", body: { reason: `  ${reason}  ` } }), params({ type: "report", id: UR }));
  assert.equal(res.status, 201);
  assert.deepEqual(fake.db.report_appeals.map((a) => [a.resolution_id, a.user_id, a.reason, a.status]), [[UR, BANNED, reason, "pending"]]);
  res = await one.POST(req("POST", `/api/appeals/report/${UR}`, { as: "bearer:ban", body: { reason } }), params({ type: "report", id: UR }));
  assert.equal(res.status, 409);
  res = await one.GET(req("GET", `/api/appeals/report/${UR}`, { as: "bearer:ban" }), params({ type: "report", id: UR }));
  assert.equal((await json(res)).appeal.status, "pending");
  // The real author of an anonymous post appeals its decision.
  res = await one.POST(req("POST", "/x", { as: "bearer:ban", body: { reason } }), params({ type: "flag", id: FR_ANON }));
  assert.equal(res.status, 201);
});

test("appeals: the rules: 20 to 1,000 characters, your own decisions only, known types", async () => {
  let res = await one.POST(req("POST", "/x", { as: "bearer:ban", body: { reason: "too short" } }), params({ type: "flag", id: FR }));
  assert.equal(res.status, 400);
  res = await one.POST(req("POST", "/x", { as: "bearer:ban", body: { reason: "x".repeat(1001) } }), params({ type: "flag", id: FR }));
  assert.equal(res.status, 400);
  res = await one.POST(req("POST", "/x", { as: "bearer:ban", body: { reason } }), params({ type: "report", id: UR_BOB }));
  assert.equal(res.status, 404);
  res = await one.POST(req("POST", "/x", { as: "bearer:alice", body: { reason } }), params({ type: "flag", id: FR }));
  assert.equal(res.status, 404);
  res = await one.GET(req("GET", "/x", { as: "bearer:ban" }), params({ type: "warning", id: FR }));
  assert.equal(res.status, 404);
  assert.equal(fake.db.flag_appeals.length + fake.db.report_appeals.length, 0);
});

// ---------------------------------------------------------------------------
// Threads
// ---------------------------------------------------------------------------

function threadPosts() {
  const base = { user_id: BOB, series_slug: "night-shifts", series_title: "Night shifts", deleted_at: null, is_draft: false, is_nsfw: false };
  fake.db.fragments.push(
    { ...base, id: "a1a1a1a1-0000-4000-8000-000000000002", title: "Two", content: "<p>second part</p>", series_position: 2, published_at: "2026-11-02T00:00:00Z", created_at: "2026-11-02" },
    { ...base, id: "a1a1a1a1-0000-4000-8000-000000000001", title: "One", content: "<p>first part</p>", series_position: 1, published_at: "2026-11-01T00:00:00Z", created_at: "2026-11-01" },
    { ...base, id: "a1a1a1a1-0000-4000-8000-000000000003", title: "Later", content: "<p>soon</p>", series_position: 3, is_draft: true, scheduled_for: "2099-01-01T00:00:00Z", published_at: null, created_at: "2026-11-03" },
  );
}

test("thread: parts in order (scheduled ones hidden), and whether you follow it", async () => {
  threadPosts();
  const res = await thread.GET(req("GET", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "night-shifts" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.title, "Night shifts");
  assert.equal(body.following, false);
  assert.deepEqual(body.parts.map((p) => [p.title, p.position, p.preview]), [["One", 1, "first part"], ["Two", 2, "second part"]]);
  // Your own: you can't follow it.
  const own = await json(await thread.GET(req("GET", "/x", { as: "bearer:bob" }), params({ id: BOB, slug: "night-shifts" })));
  assert.equal(own.following, null);
  assert.equal((await thread.GET(req("GET", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "nope" }))).status, 404);
  assert.equal((await thread.GET(req("GET", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "Bad Slug" }))).status, 404);
  assert.equal((await thread.GET(req("GET", "/x"), params({ id: BOB, slug: "night-shifts" }))).status, 401);
});

test("thread: follow and unfollow; not your own, not one that isn't there", async () => {
  threadPosts();
  let res = await follow.PUT(req("PUT", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "night-shifts" }));
  assert.deepEqual(await json(res), { following: true });
  assert.deepEqual(fake.db.series_follows.map((f) => [f.user_id, f.author_id, f.series_slug]), [[ALICE, BOB, "night-shifts"]]);
  const again = await json(await thread.GET(req("GET", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "night-shifts" })));
  assert.equal(again.following, true);
  res = await follow.DELETE(req("DELETE", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "night-shifts" }));
  assert.deepEqual(await json(res), { following: false });
  assert.equal(fake.db.series_follows.length, 0);
  assert.equal((await follow.PUT(req("PUT", "/x", { as: "bearer:bob" }), params({ id: BOB, slug: "night-shifts" }))).status, 400);
  assert.equal((await follow.PUT(req("PUT", "/x", { as: "bearer:alice" }), params({ id: BOB, slug: "gone" }))).status, 404);
  assert.equal((await follow.PUT(req("PUT", "/x", { as: "bearer:sam" }), params({ id: BOB, slug: "night-shifts" }))).status, 403);
  void SAM;
});
