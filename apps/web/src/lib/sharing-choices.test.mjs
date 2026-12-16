// Run with: npm test
// Sharing choices kept through drafts and chapters (F.30).
import { test } from "node:test";
import assert from "node:assert/strict";

import { getDraft } from "./server/profile-tabs.ts";
import { chapterInput } from "./chapter-input.ts";

const ME = "aaaaaaaa-0000-0000-0000-000000000001";
const DRAFT = "dddddddd-0000-0000-0000-000000000001";

/** Just enough of a Supabase client for getDraft: one fragment row, no story, no tags. */
function fakeClient(row) {
  const result = (data) => {
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      maybeSingle: async () => ({ data, error: null }),
      then: (resolve) => resolve({ data: Array.isArray(data) ? data : [], error: null }),
    };
    return q;
  };
  return { from: (table) => result(table === "fragments" ? row : []) };
}

const base = {
  id: DRAFT,
  title: "Night shift",
  content: "<p>words</p>",
  story_id: null,
  series_slug: null,
  series_title: null,
  community_id: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
  comments_open: true,
  reactions_open: true,
  is_nsfw: false,
  is_anonymous: false,
  visibility: "public",
  content_warning: null,
  series_position: null,
  user_id: ME,
  is_draft: true,
  deleted_at: null,
};

test("a draft comes back with reposts off when it was saved with them off", async () => {
  const draft = await getDraft(fakeClient({ ...base, allow_reposts: false, quote_of: null }), ME, DRAFT);
  assert.equal(draft.allowReposts, false);
  assert.equal(draft.quoteOf, null);
});

test("a quote draft comes back with the post it quotes", async () => {
  const quoted = "qqqqqqqq-0000-0000-0000-000000000001";
  const draft = await getDraft(fakeClient({ ...base, allow_reposts: true, quote_of: quoted }), ME, DRAFT);
  assert.equal(draft.allowReposts, true);
  assert.equal(draft.quoteOf, quoted);
});

test("someone else's draft, or a published post, isn't returned", async () => {
  assert.equal(await getDraft(fakeClient({ ...base, user_id: "someone-else", allow_reposts: false }), ME, DRAFT), null);
  assert.equal(await getDraft(fakeClient({ ...base, is_draft: false, allow_reposts: false }), ME, DRAFT), null);
});

test("a new chapter's reposts switch reaches createPost as sent", () => {
  assert.equal(chapterInput("s1", { content: "<p>x</p>", allowReposts: false }).allowReposts, false);
  // F.32: a chapter's own sensitive answer is passed on; left out stays left out.
  assert.equal(chapterInput("s1", { content: "<p>x</p>", isSensitive: true }).isSensitive, true);
  assert.equal(chapterInput("s1", { content: "<p>x</p>", isSensitive: false }).isSensitive, false);
  assert.equal(chapterInput("s1", { content: "<p>x</p>" }).isSensitive, undefined);
  assert.equal(chapterInput("s1", { content: "<p>x</p>", allowReposts: true }).allowReposts, true);
  // Left out: undefined, so createPost takes the previous chapter's setting.
  assert.equal(chapterInput("s1", { content: "<p>x</p>" }).allowReposts, undefined);
  assert.equal(chapterInput("s1", { content: "<p>x</p>", allowReposts: "no" }).allowReposts, undefined);
  assert.equal(chapterInput("s1", {}).storyId, "s1");
});

test("an anonymous chapter is passed on to be refused, never quietly named", () => {
  assert.equal(chapterInput("s1", { content: "<p>x</p>", isAnonymous: true }).isAnonymous, true);
  assert.equal(chapterInput("s1", { content: "<p>x</p>" }).isAnonymous, false);
});
