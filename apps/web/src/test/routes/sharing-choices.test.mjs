// Run with: npm test
// F.30: who sees a post and whose name is on it never change without the
// writer's say-so, and sharing choices survive drafts and chapters.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json } from "../helpers.mjs";

const posts = await import("../../app/api/posts/route.ts");
const postById = await import("../../app/api/posts/[id]/route.ts");
const chapters = await import("../../app/api/stories/[id]/chapters/route.ts");
const drafts = await import("../../app/api/me/drafts/[id]/route.ts");
const storiesRoute = await import("../../app/api/stories/route.ts");

const STORY = "5f300000-0000-4000-8000-000000000001";
const ORIGINAL = "0f300000-0000-4000-8000-000000000001";
const PAST = "2026-12-01T00:00:00+00:00";

const create = (body, as = "bearer:alice") => posts.POST(req("POST", "/api/posts", { as, body }));
const patch = (id, body, as = "bearer:alice") => postById.PATCH(req("PATCH", `/api/posts/${id}`, { as, body }), params({ id }));
const addChapter = (body, as = "bearer:alice") =>
  chapters.POST(req("POST", `/api/stories/${STORY}/chapters`, { as, body }), params({ id: STORY }));
const getDraft = (id, as = "bearer:alice") => drafts.GET(req("GET", `/api/me/drafts/${id}`, { as }), params({ id }));
const row = (id) => fake.db.fragments.find((f) => f.id === id);

beforeEach(() => {
  seed();
  fake.db.fragments = [
    // Bob's public post, which Alice may quote.
    { id: ORIGINAL, user_id: BOB, visibility: "public", allow_reposts: true, is_draft: false, deleted_at: null, published_at: PAST },
  ];
  fake.db.fragments_tags = [];
  fake.db.tags = [];
  fake.db.notifications = [];
  fake.db.stories = [
    { id: STORY, user_id: ALICE, title: "Salt Letters", is_nsfw: false, content_warning: null, community_id: null },
  ];
});

// ---------------------------------------------------------------------------
// 1. Impossible combinations are refused, whatever the client sends
// ---------------------------------------------------------------------------

test("anonymous with Followers or Mutuals is refused, never widened", async () => {
  for (const visibility of ["followers", "mutuals"]) {
    const res = await create({ content: "<p>x</p>", isAnonymous: true, visibility });
    assert.equal(res.status, 400);
    assert.equal((await json(res)).error, "Anonymous posts can be Public or Link only, not Followers or Mutuals.");
  }
  assert.equal(fake.db.fragments.length, 1, "nothing was posted");
  assert.equal((await create({ content: "<p>x</p>", isAnonymous: true, visibility: "ghost" })).status, 201);
});

test("an anonymous thread or chapter is refused, never named", async () => {
  const thread = await create({ content: "<p>x</p>", isAnonymous: true, seriesTitle: "Night shifts" });
  assert.equal(thread.status, 400);
  assert.match((await json(thread)).error, /Threads show your name/);

  const viaPosts = await create({ content: "<p>x</p>", isAnonymous: true, storyId: STORY });
  assert.equal(viaPosts.status, 400);
  assert.match((await json(viaPosts)).error, /Stories show your name/);

  const viaChapters = await addChapter({ content: "<p>x</p>", isAnonymous: true });
  assert.equal(viaChapters.status, 400);
  assert.match((await json(viaChapters)).error, /Stories show your name/);
  assert.equal(fake.db.fragments.length, 1, "nothing was posted");
});

test("PATCH checks the post as it will be: anonymous on a Followers post is refused", async () => {
  const { id } = await json(await create({ content: "<p>x</p>", visibility: "followers" }));
  const res = await patch(id, { isAnonymous: true });
  assert.equal(res.status, 400);
  assert.equal(row(id).visibility, "followers");
  assert.notEqual(row(id).is_anonymous, true);
});

// ---------------------------------------------------------------------------
// 2. Sharing choices through drafts and chapters
// ---------------------------------------------------------------------------

test("a draft saved with reposts off comes back off, and publishes off", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, allowReposts: false }));
  const { draft } = await json(await getDraft(id));
  assert.equal(draft.allowReposts, false);
  assert.equal(draft.quoteOf, null);
  // The app publishes with what it got back.
  assert.equal((await patch(id, { isDraft: false, allowReposts: draft.allowReposts })).status, 200);
  assert.equal(row(id).allow_reposts, false);
  // Publishing without the field keeps it off too.
  const second = await json(await create({ content: "<p>draft 2</p>", isDraft: true, allowReposts: false }));
  assert.equal((await patch(second.id, { isDraft: false })).status, 200);
  assert.equal(row(second.id).allow_reposts, false);
});

test("a quote draft comes back with the post it quotes", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, quoteOf: ORIGINAL }));
  const { draft } = await json(await getDraft(id));
  assert.equal(draft.quoteOf, ORIGINAL);
  assert.equal((await getDraft(id, "bearer:bob")).status, 404, "only yours");
});

test("a new chapter keeps the switch it was sent", async () => {
  const off = await json(await addChapter({ content: "<p>one</p>", allowReposts: false }));
  assert.equal(row(off.id).allow_reposts, false);
  const on = await json(await addChapter({ content: "<p>two</p>", allowReposts: true }));
  assert.equal(row(on.id).allow_reposts, true);
});

test("a chapter sent without the switch takes the previous chapter's, not on", async () => {
  const first = await json(await addChapter({ content: "<p>one</p>", allowReposts: false }));
  assert.equal(row(first.id).allow_reposts, false);
  const next = await json(await addChapter({ content: "<p>two</p>" }));
  assert.equal(row(next.id).allow_reposts, false);
});

test("a story's first chapter without the switch starts on", async () => {
  const first = await json(await addChapter({ content: "<p>one</p>" }));
  assert.equal(row(first.id).allow_reposts, true);
});

test("your story list says where a new chapter's reposts switch starts (F.31)", async () => {
  const mine = async () =>
    (await json(await storiesRoute.GET(req("GET", "/api/stories", { as: "bearer:alice" })))).stories.find((s) => s.id === STORY);
  // No chapters yet: null (the composers start the first chapter on).
  assert.equal((await mine()).lastChapterAllowsReposts, null);
  // (The database numbers chapters; the fake doesn't, so number them here.)
  const one = await json(await addChapter({ content: "<p>one</p>", allowReposts: true }));
  row(one.id).chapter_position = 1;
  assert.equal((await mine()).lastChapterAllowsReposts, true);
  const two = await json(await addChapter({ content: "<p>two</p>", allowReposts: false }));
  row(two.id).chapter_position = 2;
  assert.equal((await mine()).lastChapterAllowsReposts, false);
  // A deleted last chapter doesn't count.
  row(two.id).deleted_at = PAST;
  assert.equal((await mine()).lastChapterAllowsReposts, true);
});

test("publishing a quote draft whose original went away: 409 quote_unavailable, nothing changes", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, quoteOf: ORIGINAL }));
  // Bob turns off reposts and quotes since.
  row(ORIGINAL).allow_reposts = false;
  const res = await patch(id, { isDraft: false });
  assert.equal(res.status, 409);
  const body = await json(res);
  assert.equal(body.code, "quote_unavailable");
  assert.equal(body.error, "The post you're quoting isn't available any more.");
  assert.equal(row(id).is_draft, true, "still a draft");
  assert.equal(row(id).quote_of, ORIGINAL);
});

test("…and with quoteOf: null it publishes without the quote", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, quoteOf: ORIGINAL }));
  row(ORIGINAL).deleted_at = PAST;
  const res = await patch(id, { isDraft: false, quoteOf: null });
  assert.equal(res.status, 200);
  assert.equal(row(id).is_draft, false);
  assert.equal(row(id).quote_of, null);
});

test("publishing a quote draft whose original is still there keeps the quote", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, quoteOf: ORIGINAL }));
  assert.equal((await patch(id, { isDraft: false })).status, 200);
  assert.equal(row(id).quote_of, ORIGINAL);
  // Saving it again as a draft never checks (only publishing does).
  const later = await json(await create({ content: "<p>draft</p>", isDraft: true, quoteOf: ORIGINAL }));
  row(ORIGINAL).allow_reposts = false;
  assert.equal((await patch(later.id, { isDraft: true, content: "<p>more</p>" })).status, 200);
});

test("quoting a post that can't be quoted says why, with the code", async () => {
  row(ORIGINAL).allow_reposts = false;
  const res = await create({ content: "<p>x</p>", quoteOf: ORIGINAL });
  assert.equal(res.status, 409);
  assert.equal((await json(res)).code, "quote_unavailable");
});
