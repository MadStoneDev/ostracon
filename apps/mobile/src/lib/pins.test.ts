/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { replaceWith } from "@ostracon/shared/feed-refresh";
import { withPin } from "./pins.ts";

test("pinning puts a post first, once; unpinning takes it out", () => {
  const view = replaceWith({ items: [{ id: "a" }, { id: "b" }], cursor: null });
  assert.deepEqual(withPin(view, { id: "c" }, true).items.map((p) => p.id), ["c", "a", "b"]);
  assert.deepEqual(withPin(view, { id: "b" }, true).items.map((p) => p.id), ["b", "a"]);
  assert.deepEqual(withPin(view, { id: "a" }, false).items.map((p) => p.id), ["b"]);
  assert.deepEqual(withPin(view, { id: "x" }, false).items.map((p) => p.id), ["a", "b"]);
});
