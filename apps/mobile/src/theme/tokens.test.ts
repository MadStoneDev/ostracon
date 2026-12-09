/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, NIGHT, contrast } from "./tokens.ts";

test("day tokens are DESIGN.md's", () => {
  assert.equal(DAY.paper, "#F6F3EE");
  assert.equal(DAY.coral, "#F29A8D");
  assert.equal(DAY.coralInk, "#B4473A");
  assert.equal(NIGHT.paper, "#171513");
  assert.equal(NIGHT.coral, "#F4A497");
});

test("text colours pass 4.5:1 on paper and sheet, day and night", () => {
  for (const p of [DAY, NIGHT]) {
    for (const bg of [p.paper, p.sheet]) {
      assert.ok(contrast(p.ink, bg) >= 4.5, `ink on ${bg}`);
      assert.ok(contrast(p.pencil, bg) >= 4.5, `pencil on ${bg}`);
      assert.ok(contrast(p.coralInk, bg) >= 4.5, `coral-ink on ${bg}`);
    }
    assert.ok(contrast(p.onCoral, p.coral) >= 4.5, "ink on coral");
    assert.ok(contrast(p.ink, p.coralTint) >= 4.5, "ink on coral tint");
  }
});

test("strong rules are 3:1 against paper (inputs, switch off)", () => {
  for (const p of [DAY, NIGHT]) assert.ok(contrast(p.ruleStrong, p.paper) >= 3, p.ruleStrong);
});
