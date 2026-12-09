// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { commentLikeRefusal, shouldNotifyCommentLike, wantsLike } from "./comment-likes.ts";

const visible = {
  comment: { deleted: false },
  post: { isDraft: false, deleted: false },
  blocked: false,
  anonymous: false,
};

test("PUT likes, DELETE unlikes, the web's button flips", () => {
  assert.equal(wantsLike(false, true), true);
  assert.equal(wantsLike(true, true), true);
  assert.equal(wantsLike(true, false), false);
  assert.equal(wantsLike(false, false), false);
  assert.equal(wantsLike(false, "toggle"), true);
  assert.equal(wantsLike(true, "toggle"), false);
});

test("a visible comment on a visible post can be liked", () => {
  assert.equal(commentLikeRefusal(visible), null);
});

test("missing, deleted or hidden comments and posts are 404", () => {
  for (const target of [
    { ...visible, comment: null },
    { ...visible, comment: { deleted: true } },
    { ...visible, post: null },
    { ...visible, post: { isDraft: true, deleted: false } },
    { ...visible, post: { isDraft: false, deleted: true } },
  ]) {
    assert.deepEqual(commentLikeRefusal(target), { error: "Comment not found", status: 404 });
  }
});

test("a block either way refuses a like on a named comment", () => {
  const refusal = commentLikeRefusal({ ...visible, blocked: true });
  assert.equal(refusal?.status, 403);
});

test("an anonymous comment never reveals a block: the like goes in, silently", () => {
  assert.equal(commentLikeRefusal({ ...visible, blocked: true, anonymous: true }), null);
  assert.equal(shouldNotifyCommentLike({ inserted: true, blocked: true, ownComment: false }), false);
});

test("only a new like on someone else's comment notifies", () => {
  assert.equal(shouldNotifyCommentLike({ inserted: true, blocked: false, ownComment: false }), true);
  assert.equal(shouldNotifyCommentLike({ inserted: false, blocked: false, ownComment: false }), false);
  assert.equal(shouldNotifyCommentLike({ inserted: true, blocked: false, ownComment: true }), false);
});
