// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  validateSupportMessage,
  escapeHtml,
  SUPPORT_LIMITS,
} from "../src/support.ts";

const good = {
  name: "Ada Lovelace",
  username: "@ada_l",
  email: "ada@example.com",
  reason: "account",
  message: "I can't sign in on my phone.",
};

test("a complete message is accepted and cleaned", () => {
  const r = validateSupportMessage(good);
  assert.equal(r.ok, true);
  assert.equal(r.value.username, "ada_l");
  assert.equal(r.value.reasonLabel, "Account Issues");
});

test("username is optional", () => {
  const r = validateSupportMessage({ ...good, username: "" });
  assert.equal(r.ok, true);
  assert.equal(r.value.username, null);
});

test("missing and invalid fields are reported per field", () => {
  const r = validateSupportMessage({
    name: " ",
    email: "not-an-email",
    reason: "nonsense",
    message: "short",
  });
  assert.equal(r.ok, false);
  assert.ok(r.errors.name);
  assert.ok(r.errors.email);
  assert.ok(r.errors.reason);
  assert.ok(r.errors.message);
});

test("line breaks can't reach one-line fields (email header injection)", () => {
  const r = validateSupportMessage({
    ...good,
    name: "Ada\r\nBcc: victim@example.com",
  });
  assert.equal(r.ok, true);
  assert.ok(!/[\r\n]/.test(r.value.name));
  const bad = validateSupportMessage({
    ...good,
    email: "ada@example.com\nBcc: x@example.com",
  });
  assert.equal(bad.ok, false);
});

test("message length limits", () => {
  const long = validateSupportMessage({
    ...good,
    message: "x".repeat(SUPPORT_LIMITS.message + 1),
  });
  assert.equal(long.ok, false);
  assert.ok(long.errors.message);
});

test("null input doesn't throw", () => {
  assert.equal(validateSupportMessage(null).ok, false);
  assert.equal(validateSupportMessage(undefined).ok, false);
});

test("escapeHtml escapes markup", () => {
  assert.equal(
    escapeHtml(`<img src=x onerror="a('b')">&`),
    "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;",
  );
});
