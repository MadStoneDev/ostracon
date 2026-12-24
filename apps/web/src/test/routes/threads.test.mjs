// Run with: npm test
// F.39: no Thread mode. A post joins a thread only by an explicit pick
// (seriesSlug); a new thread's name never joins an old one; your threads
// for Write's picker; the next part number; Drafts' count.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json } from "../helpers.mjs";

const posts = await import("../../app/api/posts/route.ts");
const postById = await import("../../app/api/posts/[id]/route.ts");
const threads = await import("../../app/api/me/threads/route.ts");
const thread = await import("../../app/api/users/[id]/series/[slug]/route.ts");
const drafts = await import("../../app/api/me/drafts/route.ts");

const P1 = "f3900000-0000-4000-8000-000000000001";
const P2 = "f3900000-0000-4000-8000-000000000002";
const P3 = "f3900000-0000-4000-8000-000000000003";
const OLD_DRAFT = "f3900000-0000-4000-8000-000000000004";
const SOLO = "f3900000-0000-4000-8000-000000000005";

const create = (body, as = "bearer:alice") => posts.POST(req("POST", "/api/posts", { as, body }));
const patch = (id, body, as = "bearer:alice") => postById.PATCH(req("PATCH", `/api/posts/${id}`, { as, body }), params({ id }));
const row = (id) => fake.db.fragments.find((f) => f.id === id);
const newest = () => fake.db.fragments[fake.db.fragments.length - 1];

const base = {
  user_id: ALICE, deleted_at: null, is_nsfw: false, is_anonymous: false, visibility: "public", story_id: null,
  comments_open: true, reactions_open: true, allow_reposts: true, quote_of: null, is_sensitive: false,
  community_id: null, content_warning: null, scheduled_for: null, revision: 1,
};
const nights = { ...base, series_slug: "night-shifts", series_title: "Night shifts", post_type: "thread" };

beforeEach(() => {
  seed();
  fake.db.fragments = [
    { ...nights, id: P1, title: "One", content: "<p>one</p>", series_position: 1, is_draft: false, published_at: "2026-12-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z" },
    { ...nights, id: P2, title: "Two", content: "<p>two</p>", series_position: 2, is_draft: false, published_at: "2026-12-05T00:00:00Z", created_at: "2026-12-05T00:00:00Z" },
    // Scheduled part 3: the next part is 4.
    { ...nights, id: P3, title: "Three", content: "<p>three</p>", series_position: 3, is_draft: true, scheduled_for: "2099-01-01T00:00:00Z", published_at: null, created_at: "2026-12-06T00:00:00Z" },
    // A draft saved in the old Thread mode, in a thread of its own.
    { ...base, id: OLD_DRAFT, title: null, content: "<p>salt</p>", series_slug: "salt", series_title: "Salt", series_position: null, is_draft: true, published_at: null, created_at: "2026-12-10T00:00:00Z", updated_at: "2026-12-10T00:00:00Z" },
    { ...base, id: SOLO, title: null, content: "<p>alone</p>", series_slug: null, series_title: null, series_position: null, is_draft: false, published_at: "2026-12-11T00:00:00Z", created_at: "2026-12-11T00:00:00Z" },
    // Bob's thread with the same name isn't Alice's.
    { ...nights, user_id: BOB, id: "f3900000-0000-4000-8000-0000000000b0", series_slug: "bobs", series_title: "Bob's", series_position: 1, is_draft: false, published_at: "2026-12-20T00:00:00Z", created_at: "2026-12-20T00:00:00Z" },
  ];
  fake.db.fragments_tags = [];
  fake.db.tags = [];
  fake.db.notifications = [];
  fake.db.series_follows = [];
});

test("your threads, newest first, with parts, last time and the next part", async () => {
  assert.equal((await threads.GET(req("GET", "/api/me/threads"))).status, 401);
  const body = await json(await threads.GET(req("GET", "/api/me/threads", { as: "bearer:alice" })));
  assert.deepEqual(
    body.threads.map((t) => [t.slug, t.title, t.parts, t.nextPart]),
    [
      ["salt", "Salt", 0, 1],
      ["night-shifts", "Night shifts", 2, 4],
    ],
  );
  assert.equal(body.threads[1].lastAt, "2026-12-05T00:00:00Z");
});

test("joining a thread is an explicit pick by slug, and takes the next part", async () => {
  const res = await create({ content: "<p>four</p>", seriesSlug: "night-shifts" });
  assert.equal(res.status, 201);
  const made = newest();
  assert.equal(made.series_slug, "night-shifts");
  assert.equal(made.series_title, "Night shifts");
  assert.equal(made.series_position, 4);
  assert.equal(made.post_type, "thread");
  // A part number sent is kept.
  await create({ content: "<p>x</p>", seriesSlug: "night-shifts", seriesPosition: 9 });
  assert.equal(newest().series_position, 9);
  // Not one of yours (Bob's), or not there: 404, nothing posted.
  const count = fake.db.fragments.length;
  assert.equal((await create({ content: "<p>x</p>", seriesSlug: "bobs" })).status, 404);
  assert.equal((await create({ content: "<p>x</p>", seriesSlug: "nope" })).status, 404);
  assert.equal(fake.db.fragments.length, count);
});

test("a new thread whose name matches an old one starts its own thread", async () => {
  const res = await create({ content: "<p>fresh</p>", seriesTitle: "Night shifts" });
  assert.equal(res.status, 201);
  const made = newest();
  assert.equal(made.series_slug, "night-shifts-2");
  assert.equal(made.series_title, "Night shifts");
  assert.equal(made.series_position, 1);
  // And the next one too.
  await create({ content: "<p>fresh again</p>", seriesTitle: "Night Shifts!" });
  assert.equal(newest().series_slug, "night-shifts-3");
  // A name with no letters a-z still makes a thread.
  await create({ content: "<p>夜</p>", seriesTitle: "夜勤" });
  assert.equal(newest().series_slug, "thread");
});

test("anonymous posts can't pick a thread", async () => {
  const res = await create({ content: "<p>x</p>", isAnonymous: true, seriesSlug: "night-shifts" });
  assert.equal(res.status, 400);
  assert.match((await json(res)).error, /Threads show your name/);
});

test("edits: its own thread stays (by slug or by name), null takes it out, another is picked by slug", async () => {
  let res = await patch(P2, { content: "<p>two!</p>", seriesTitle: "Night shifts", seriesPosition: 2 });
  assert.equal(res.status, 200);
  assert.equal(row(P2).series_slug, "night-shifts");
  res = await patch(P2, { content: "<p>two!!</p>", seriesSlug: "night-shifts", seriesPosition: 5 });
  assert.equal(row(P2).series_slug, "night-shifts");
  assert.equal(row(P2).series_position, 5);
  // Left out: kept.
  await patch(P2, { title: "Two again" });
  assert.equal(row(P2).series_slug, "night-shifts");
  // Not in a thread.
  res = await patch(P2, { seriesSlug: null, seriesTitle: null });
  assert.equal(res.status, 200);
  assert.equal(row(P2).series_slug, null);
  assert.equal(row(P2).series_position, null);
  assert.equal(row(P2).post_type, "vent");
  // A post on its own joins a thread only by its slug.
  res = await patch(SOLO, { seriesSlug: "salt" });
  assert.equal(res.status, 200);
  assert.equal(row(SOLO).series_slug, "salt");
  assert.equal(row(SOLO).series_title, "Salt");
});

test("the thread's next part, for the writer's Add part N", async () => {
  const own = await json(await thread.GET(req("GET", "/x", { as: "bearer:alice" }), params({ id: ALICE, slug: "night-shifts" })));
  assert.equal(own.nextPart, 4, "past the scheduled part");
  const theirs = await json(await thread.GET(req("GET", "/x", { as: "bearer:bob" }), params({ id: ALICE, slug: "night-shifts" })));
  assert.equal(theirs.nextPart, 3);
});

test("Drafts: a count for Write's link, and a thread's slug on old Thread mode drafts", async () => {
  const body = await json(await drafts.GET(req("GET", "/api/me/drafts", { as: "bearer:alice" })));
  assert.equal(body.total, 1, "scheduled posts aren't drafts");
  assert.equal(body.drafts[0].id, OLD_DRAFT);
  assert.equal(body.drafts[0].kind, "thread");
  assert.equal(body.drafts[0].seriesSlug, "salt");
});
