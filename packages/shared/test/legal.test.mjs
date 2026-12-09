// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { safeNextPath, TERMS_VERSION, PRIVACY_VERSION } from "../src/legal.ts";

test("versions are dates the database accepts", () => {
  assert.match(TERMS_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(PRIVACY_VERSION, /^\d{4}-\d{2}-\d{2}$/);
});

test("safeNextPath keeps in-app paths", () => {
  assert.equal(safeNextPath("/messages/abc?x=1"), "/messages/abc?x=1");
  assert.equal(safeNextPath("/explore"), "/explore");
});

test("safeNextPath refuses anything that could leave the site", () => {
  for (const bad of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "explore",
    "",
    null,
    undefined,
    "/ok\nSet-Cookie: x",
    "/accept-terms",
    "/accept-terms?next=/explore",
  ]) {
    assert.equal(safeNextPath(bad), "/explore", String(bad));
  }
});
