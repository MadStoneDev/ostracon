// Run with: npm test
// F.21: PATCH /api/posts/:id takes tags (carrying on with a draft), with the
// same rules as posting.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fake, seed, req, json } from "../helpers.mjs";

const posts = await import("../../app/api/posts/route.ts");
const postById = await import("../../app/api/posts/[id]/route.ts");

const GRIEF = "7a900000-0000-4000-8000-000000000001";
const create = (body) => posts.POST(req("POST", "/api/posts", { as: "bearer:alice", body }));
const patch = (id, body, as = "bearer:alice") =>
  postById.PATCH(req("PATCH", `/api/posts/${id}`, { as, body }), { params: Promise.resolve({ id }) });
const tagsOf = (id) =>
  fake.db.fragments_tags
    .filter((t) => t.fragment_id === id)
    .map((t) => fake.db.tags.find((x) => x.id === t.tag_id)?.tag)
    .sort();

beforeEach(() => {
  seed();
  fake.db.fragments = [];
  fake.db.fragments_tags = [];
  fake.db.tags = [{ id: GRIEF, tag: "grief", slug: "grief" }];
});

test("a draft's tags change when tags are sent, and stay when they aren't", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, customTags: ["grief"] }));
  assert.deepEqual(tagsOf(id), ["grief"]);

  // Saving without tags keeps them.
  assert.equal((await patch(id, { content: "<p>draft, longer</p>", isDraft: true })).status, 200);
  assert.deepEqual(tagsOf(id), ["grief"]);

  // New names are created, existing ones reused (any case), the rest dropped.
  assert.equal((await patch(id, { isDraft: false, customTags: ["Night shift", "GRIEF"] })).status, 200);
  assert.deepEqual(tagsOf(id), ["Night shift", "grief"]);

  // By id, too; an empty pair clears them.
  assert.equal((await patch(id, { tagIds: [GRIEF] })).status, 200);
  assert.deepEqual(tagsOf(id), ["grief"]);
  assert.equal((await patch(id, { tagIds: [], customTags: [] })).status, 200);
  assert.deepEqual(tagsOf(id), []);
});

test("the posting rules apply: explicit tags and too many are refused, and nothing changes", async () => {
  const { id } = await json(await create({ content: "<p>draft</p>", isDraft: true, customTags: ["grief"] }));
  const explicit = await patch(id, { content: "<p>new words</p>", customTags: ["kink"] });
  assert.equal(explicit.status, 400);
  assert.deepEqual(tagsOf(id), ["grief"]);
  assert.equal(fake.db.fragments.find((f) => f.id === id).content, "<p>draft</p>", "the post isn't saved either");

  const many = Array.from({ length: 21 }, (_, i) => `tag${i}`);
  assert.equal((await patch(id, { customTags: many })).status, 400);
  assert.deepEqual(tagsOf(id), ["grief"]);
});

test("only your own post's tags", async () => {
  const { id } = await json(await create({ content: "<p>mine</p>", customTags: ["grief"] }));
  assert.equal((await patch(id, { customTags: [] }, "bearer:bob")).status, 403);
  assert.deepEqual(tagsOf(id), ["grief"]);
});
