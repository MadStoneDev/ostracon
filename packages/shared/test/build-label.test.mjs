import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLabel } from "@ostracon/shared/build-label";

test("the version and the short commit hash", () => {
  assert.equal(buildLabel("0.6.0", "773832952e87f38a40ff9de6318a4f730cf2a90e"), "Ostracon 0.6.0 · 7738329");
  assert.equal(buildLabel("0.6.0", " 7738329\n"), "Ostracon 0.6.0 · 7738329");
});

test("no commit, or something that isn't one: the version alone", () => {
  for (const c of [undefined, null, "", "HEAD", "unknown", "abc", 7738329]) assert.equal(buildLabel("0.6.0", c), "Ostracon 0.6.0");
});
