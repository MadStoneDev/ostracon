// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { communityRuleTitles, siteRuleTitle, SITE_RULES } from "./site-rules.ts";

test("site rules: unique ids, titles; community rules read from jsonb", () => {
  assert.equal(new Set(SITE_RULES.map((r) => r.id)).size, SITE_RULES.length);
  assert.equal(siteRuleTitle("harassment"), "Harassment or bullying");
  assert.equal(siteRuleTitle("nope"), null);
  assert.deepEqual(
    communityRuleTitles([{ title: " Be kind ", description: "x" }, { title: "" }, null, { description: "no title" }, "x"]),
    ["Be kind"],
  );
  assert.deepEqual(communityRuleTitles(null), []);
});
