// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { turnstileDecision } from "./turnstile-policy.ts";

test("production: no token is refused", () => {
  for (const token of [undefined, null, "", "   "]) {
    assert.deepEqual(
      turnstileDecision({ token, secretConfigured: true, production: true }),
      { action: "refuse", reason: "missing-token" },
    );
  }
});

test("production: missing secret fails closed", () => {
  assert.deepEqual(
    turnstileDecision({ token: "t", secretConfigured: false, production: true }),
    { action: "refuse", reason: "not-configured" },
  );
});

test("production: a token is verified", () => {
  assert.deepEqual(
    turnstileDecision({ token: "t", secretConfigured: true, production: true }),
    { action: "verify" },
  );
});

test("development: skipped without keys or token, verified with both", () => {
  assert.deepEqual(
    turnstileDecision({ token: undefined, secretConfigured: true, production: false }),
    { action: "skip" },
  );
  assert.deepEqual(
    turnstileDecision({ token: "t", secretConfigured: false, production: false }),
    { action: "skip" },
  );
  assert.deepEqual(
    turnstileDecision({ token: "t", secretConfigured: true, production: false }),
    { action: "verify" },
  );
});
