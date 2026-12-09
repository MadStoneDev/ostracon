// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { checkDisplayName, personName } from "../src/display-name.ts";

test("one name: the display name, else @handle", () => {
  assert.equal(personName("Sal", "sal_99"), "Sal");
  assert.equal(personName("  Sal  ", "sal_99"), "Sal");
  assert.equal(personName(null, "sal_99"), "@sal_99");
  assert.equal(personName("   ", "sal_99"), "@sal_99");
  assert.equal(personName(undefined, null), "Someone");
});

test("display names are tidied and capped", () => {
  assert.deepEqual(checkDisplayName("  a\\nb  "), { ok: true, value: "a\\nb" });
  assert.deepEqual(checkDisplayName("a\nb"), { ok: true, value: "a b" });
  assert.deepEqual(checkDisplayName(""), { ok: true, value: null });
  assert.equal(checkDisplayName("x".repeat(41)).ok, false);
});
