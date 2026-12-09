// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { plainTextToHtml } from "../src/plain-text.ts";

test("reply text is escaped, not parsed", () => {
  assert.equal(plainTextToHtml("  <3 you & me  "), "&lt;3 you &amp; me");
  assert.equal(plainTextToHtml("<script>x</script>"), "&lt;script&gt;x&lt;/script&gt;");
  assert.equal(plainTextToHtml("line one\nline two"), "line one\nline two");
});
