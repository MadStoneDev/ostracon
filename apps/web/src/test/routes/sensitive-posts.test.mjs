// Run with: npm test
// F.32: crisis wording asks "sensitive?" before a post or chapter goes up
// (409 confirm_sensitive, nothing saved); the resend with isSensitive true,
// or sensitiveConfirmed ("Post as is", F.33), is the writer's answer. The
// composers send isSensitive every time, so false alone still asks. Staff
// are flagged and pushed whenever such a post is published, either way.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, fake, seed, req, params, json, settled } from "../helpers.mjs";

const posts = await import("../../app/api/posts/route.ts");
const postById = await import("../../app/api/posts/[id]/route.ts");
const chapters = await import("../../app/api/stories/[id]/chapters/route.ts");

const STORY = "5f320000-0000-4000-8000-000000000001";
const CRISIS = "<p>honestly I might just kms tonight</p>";

const create = (body) => posts.POST(req("POST", "/api/posts", { as: "bearer:alice", body }));
const patch = (id, body) => postById.PATCH(req("PATCH", `/api/posts/${id}`, { as: "bearer:alice", body }), params({ id }));
const addChapter = (body) =>
  chapters.POST(req("POST", `/api/stories/${STORY}/chapters`, { as: "bearer:alice", body }), params({ id: STORY }));
const row = (id) => fake.db.fragments.find((f) => f.id === id);
const flags = () => (fake.db.posts_moderation ?? []).filter((m) => m.reason === "self_harm");
const staffPushes = () => fake.pushes.filter((p) => p.kind === "staff_priority");

async function asksFirst(res) {
  assert.equal(res.status, 409);
  const body = await json(res);
  assert.equal(body.code, "confirm_sensitive");
  assert.ok(body.error);
}

beforeEach(() => {
  seed();
  fake.db.fragments = [];
  fake.db.fragments_tags = [];
  fake.db.tags = [];
  fake.db.posts_moderation = [];
  fake.db.subscriptions = [];
  fake.db.stories = [
    { id: STORY, user_id: ALICE, title: "Salt Letters", is_nsfw: false, content_warning: null, community_id: null },
  ];
});

test("crisis wording, nothing said: 409 confirm_sensitive and nothing is published", async () => {
  await asksFirst(await create({ content: CRISIS, customTags: ["new tag"] }));
  await settled();
  assert.equal(fake.db.fragments.length, 0);
  assert.equal(fake.db.tags.length, 0, "not even a new tag");
  assert.equal(flags().length, 0);
  assert.equal(staffPushes().length, 0);
});

test("false alone isn't an answer (the composers always send it)", async () => {
  await asksFirst(await create({ content: CRISIS, isSensitive: false }));
  assert.equal(fake.db.fragments.length, 0);
});

test("the resend is the answer: sensitive, or post as is; flagged and pushed either way", async () => {
  for (const isSensitive of [true, false]) {
    fake.db.posts_moderation = [];
    fake.pushes.length = 0;
    const res = await create({ content: CRISIS, isSensitive, sensitiveConfirmed: !isSensitive });
    assert.equal(res.status, 201);
    const body = await json(res);
    assert.equal(body.showCrisisResources, undefined, "no crisis panel after posting any more");
    await settled();
    assert.equal(row(body.id).is_sensitive, isSensitive);
    assert.equal(flags().length, 1, `flagged (sensitive: ${isSensitive})`);
    assert.equal(flags()[0].risk_level, "critical");
    assert.equal(staffPushes().length, 1, `pushed (sensitive: ${isSensitive})`);
  }
});

test("no crisis wording: posts without asking, not sensitive; sensitive can be chosen anyway", async () => {
  let res = await create({ content: "<p>ran 10 kms this morning</p>" });
  assert.equal(res.status, 201);
  assert.equal(row((await json(res)).id).is_sensitive, false);
  res = await create({ content: "<p>a rough week</p>", isSensitive: true });
  assert.equal(row((await json(res)).id).is_sensitive, true);
  await settled();
  assert.equal(flags().length, 0);
});

test("drafts aren't asked; publishing the draft is", async () => {
  const res = await create({ content: CRISIS, isDraft: true });
  assert.equal(res.status, 201);
  const { id } = await json(res);
  await settled();
  assert.equal(flags().length, 0, "staff can't see drafts");

  await asksFirst(await patch(id, { isDraft: false }));
  assert.equal(row(id).is_draft, true, "still a draft");

  await asksFirst(await patch(id, { isDraft: false, isSensitive: false }));
  assert.equal((await patch(id, { isDraft: false, isSensitive: false, sensitiveConfirmed: true })).status, 200);
  await settled();
  assert.equal(row(id).is_draft, false);
  assert.equal(row(id).is_sensitive, false);
  assert.equal(flags().length, 1);
});

test("editing a live post: asked when new words have crisis wording; sensitive can be turned on or off", async () => {
  const { id } = await json(await create({ content: "<p>an ordinary day</p>" }));
  await asksFirst(await patch(id, { content: CRISIS }));
  assert.equal(row(id).content, "<p>an ordinary day</p>", "unchanged");

  assert.equal((await patch(id, { content: CRISIS, isSensitive: true })).status, 200);
  assert.equal(row(id).is_sensitive, true);
  // Left out: kept, and not asked again.
  assert.equal((await patch(id, { commentsOpen: false })).status, 200);
  assert.equal(row(id).is_sensitive, true);
  assert.equal((await patch(id, { isSensitive: false })).status, 200);
  assert.equal(row(id).is_sensitive, false);
  // Same words, a settings change: not asked again.
  assert.equal((await patch(id, { reactionsOpen: false })).status, 200);
});

test("story chapters are asked too, and keep their own answer", async () => {
  await asksFirst(await addChapter({ content: CRISIS }));
  assert.equal(fake.db.fragments.length, 0);
  const res = await addChapter({ content: CRISIS, isSensitive: true });
  assert.equal(res.status, 201);
  assert.equal(row((await json(res)).id).is_sensitive, true);
});

test("scheduled posts are asked when they're scheduled", async () => {
  fake.db.subscriptions = [{
    id: "sub-alice", profile_id: ALICE, status: "active",
    current_period_end: new Date(Date.now() + 20 * 864e5).toISOString(),
  }];
  const later = new Date(Date.now() + 3 * 864e5).toISOString();
  await asksFirst(await create({ content: CRISIS, scheduledFor: later }));
  assert.equal(fake.db.fragments.length, 0);
  const res = await create({ content: CRISIS, scheduledFor: later, isSensitive: true });
  assert.equal(res.status, 201);
  assert.equal(row((await json(res)).id).is_sensitive, true);
});

test("a sensitive post can't be quoted", async () => {
  const BOB_POST = "0f320000-0000-4000-8000-000000000001";
  fake.db.fragments = [{
    id: BOB_POST, user_id: "b0b00000-0000-4000-8000-000000000002", visibility: "public", allow_reposts: true,
    is_sensitive: true, is_draft: false, deleted_at: null, published_at: "2026-12-01T00:00:00+00:00",
  }];
  const res = await create({ content: "<p>this</p>", quoteOf: BOB_POST });
  assert.equal(res.status, 409);
  assert.equal((await json(res)).code, "quote_unavailable");
  assert.equal(fake.db.fragments.length, 1);
});
