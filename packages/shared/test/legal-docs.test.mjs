// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEGAL_DOCS, parseLegalDoc } from "../src/legal-docs.ts";
import { PRIVACY_VERSION, TERMS_VERSION } from "../src/legal.ts";

test("both documents carry the versions people accept", () => {
  assert.equal(LEGAL_DOCS.terms.version, TERMS_VERSION);
  assert.equal(LEGAL_DOCS.privacy.version, PRIVACY_VERSION);
  assert.equal(LEGAL_DOCS.terms.sections.length, 13);
  assert.equal(LEGAL_DOCS.privacy.sections.length, 10);
});

test("the app takes the server's copy, and keeps its own for anything else", () => {
  const sent = JSON.parse(JSON.stringify({ ...LEGAL_DOCS.terms, version: "2027-01-01" }));
  assert.deepEqual(parseLegalDoc(sent, "terms"), sent);
  assert.equal(parseLegalDoc(sent, "privacy"), null);
  assert.equal(parseLegalDoc({ ...sent, sections: [] }, "terms"), null);
  assert.equal(parseLegalDoc({ ...sent, sections: [{ title: "1", blocks: [{ type: "table", rows: [] }] }] }, "terms"), null);
  assert.equal(parseLegalDoc({ error: "Not found" }, "terms"), null);
});
