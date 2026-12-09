/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { commentLikeRefusal, readCommentLike } from "./comment-likes.ts";

test("the route's answer is read as it comes; anything else is null", () => {
  assert.deepEqual(readCommentLike({ liked: true, likeCount: 3 }), { liked: true, likeCount: 3 });
  assert.deepEqual(readCommentLike({ liked: false, likeCount: 0 }), { liked: false, likeCount: 0 });
  assert.deepEqual(readCommentLike({ liked: false, likeCount: -1 }), { liked: false, likeCount: 0 });
  assert.equal(readCommentLike({ liked: "yes", likeCount: 1 }), null);
  assert.equal(readCommentLike({ liked: true }), null);
  assert.equal(readCommentLike(null), null);
});

test("403 without an account code is a block", () => {
  assert.match(commentLikeRefusal(true, 403, { error: "Not allowed" })!, /blocked/);
});

test("404 says the comment is gone", () => {
  assert.match(commentLikeRefusal(true, 404)!, /isn't here any more, so it can't be liked/);
  assert.equal(commentLikeRefusal(false, 404), "This comment isn't here any more.");
});

test("account refusals, rate limits and server errors fall through", () => {
  assert.equal(commentLikeRefusal(true, 403, { error: "Suspended", code: "suspended" }), null);
  assert.equal(commentLikeRefusal(true, 429), null);
  assert.equal(commentLikeRefusal(true, 503), null);
  assert.equal(commentLikeRefusal(true, 500), null);
});
