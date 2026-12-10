// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  appendPage,
  applyPending,
  countNew,
  emptyFeedView,
  newPostsLabel,
  receiveFirstPage,
  removeFromFeed,
  replaceWith,
  trimForStorage,
  updateInPlace,
} from "../src/feed-refresh.ts";

const p = (id, v = 0) => ({ id, v });
const ids = (list) => list.map((x) => x.id);

test("an empty feed shows the first page at once", () => {
  const v = receiveFirstPage(emptyFeedView(), { items: [p("a"), p("b")], cursor: "c1" });
  assert.deepEqual(ids(v.items), ["a", "b"]);
  assert.equal(v.cursor, "c1");
  assert.equal(v.newCount, 0);
  assert.deepEqual(v.first, { count: 2, cursor: "c1" });
});

test("new posts wait behind the pill; nothing on screen moves", () => {
  const shown = replaceWith({ items: [p("b"), p("c")], cursor: "c1" });
  const v = receiveFirstPage(shown, { items: [p("x"), p("y"), p("b", 1), p("c")], cursor: "c2" });
  assert.deepEqual(ids(v.items), ["b", "c"]);
  assert.equal(v.items[0].v, 1, "updated in place");
  assert.equal(v.newCount, 2);
  assert.equal(v.cursor, "c1");
  const applied = applyPending(v);
  assert.deepEqual(ids(applied.items), ["x", "y", "b", "c"]);
  assert.equal(applied.cursor, "c2");
  assert.equal(applied.pending, null);
});

test("a ranked feed that reshuffles doesn't reorder the screen", () => {
  const shown = replaceWith({ items: [p("a"), p("b"), p("c")], cursor: "c1" });
  const v = receiveFirstPage(shown, { items: [p("c"), p("a"), p("b")], cursor: "c1" });
  assert.deepEqual(ids(v.items), ["a", "b", "c"]);
  assert.equal(v.pending, null);
  assert.equal(v.newCount, 0);
});

test("unchanged posts keep their identity", () => {
  const list = [p("a"), p("b")];
  assert.equal(updateInPlace(list, []), list);
});

test("countNew", () => {
  assert.equal(countNew([p("a")], [p("a"), p("b")]), 1);
});

test("appendPage never shows a post twice", () => {
  const v = appendPage(replaceWith({ items: [p("a"), p("b")], cursor: "c1" }), { items: [p("b"), p("c")], cursor: null });
  assert.deepEqual(ids(v.items), ["a", "b", "c"]);
  assert.equal(v.cursor, null);
});

test("removeFromFeed recounts what's waiting", () => {
  const v = receiveFirstPage(replaceWith({ items: [p("a")], cursor: null }), { items: [p("n"), p("a")], cursor: null });
  const r = removeFromFeed(v, (x) => x.id !== "n");
  assert.equal(r.newCount, 0);
});

test("trimForStorage keeps the first page and its cursor", () => {
  let v = replaceWith({ items: [p("a"), p("b")], cursor: "c1" });
  v = appendPage(v, { items: [p("c"), p("d")], cursor: "c2" });
  assert.equal(trimForStorage(v, 10), v);
  const t = trimForStorage(v, 3);
  assert.deepEqual(ids(t.items), ["a", "b"]);
  assert.equal(t.cursor, "c1");
});

test("newPostsLabel", () => {
  assert.equal(newPostsLabel(0), null);
  assert.equal(newPostsLabel(1), "1 new post");
  assert.equal(newPostsLabel(4), "4 new posts");
  assert.equal(newPostsLabel(250), "99+ new posts");
});
