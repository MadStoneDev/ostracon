/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { appSafeTags, isExplicitTag } from "./tags.ts";

test("explicit tags never show in the app, whatever the category says", () => {
  assert.equal(isExplicitTag({ tag: "slow burn", category: "kink" }), true);
  assert.equal(isExplicitTag({ tag: "kinky", category: null }), true);
  assert.equal(isExplicitTag({ tag: "grief", category: "trigger" }), false);
  assert.equal(isExplicitTag({ tag: "nonconformist", category: null }), false);
  assert.deepEqual(
    appSafeTags([{ tag: "grief" }, { tag: "bdsm" }, { tag: "hurt/comfort", category: "theme" }]).map((t) => t.tag),
    ["grief", "hurt/comfort"],
  );
});
