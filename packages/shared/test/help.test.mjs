// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { HELP_FAQS, HELP_LINKS, helpAnswerText } from "../src/help.ts";

test("every question has an answer, and links are site paths or mail/phone", () => {
  assert.ok(HELP_FAQS.length >= 5);
  for (const f of HELP_FAQS) {
    assert.ok(f.q.endsWith("?"), f.q);
    assert.ok(helpAnswerText(f.a).length > 20, f.q);
    for (const p of f.a) {
      if (typeof p !== "string") assert.match(p.href, /^(\/[a-z-]+|mailto:|tel:)/);
    }
  }
  assert.deepEqual(HELP_LINKS.map((l) => l.href), ["/terms-of-service", "/privacy-policy"]);
});

test("answers read as one text", () => {
  const data = HELP_FAQS.find((f) => f.q.startsWith("How do I download"));
  assert.match(helpAnswerText(data.a), /Our Privacy Policy explains/);
});
