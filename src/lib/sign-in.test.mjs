// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { CODE_LENGTH, cleanCode, signInErrorMessage } from "./sign-in.ts";
import { isSignInCode, signInEmail } from "./sign-in-email.ts";
import { likeExactly, usernameFormatProblem, usernameMessage } from "./usernames.ts";

test("codes are six digits; pasted text is cleaned", () => {
  assert.equal(CODE_LENGTH, 6);
  assert.equal(cleanCode("12 34-56"), "123456");
  assert.equal(cleanCode("1234567"), "123456");
  assert.equal(cleanCode("abc"), "");
});

test("email link errors read plainly", () => {
  assert.match(signInErrorMessage("invalid_or_expired_link"), /expired/);
  assert.match(signInErrorMessage(["too_many_accounts"]), /5 accounts/);
  assert.match(signInErrorMessage("something_else"), /couldn't sign you in/);
  assert.equal(signInErrorMessage(undefined), null);
});

test("the sign-in email has the code and the link", () => {
  const { subject, html, text } = signInEmail({
    code: "482913",
    link: "https://ostracon.app/auth/confirm?token_hash=abc&type=magiclink",
    siteUrl: "https://ostracon.app",
  });
  assert.equal(subject, "482913 is your Ostracon sign-in code");
  assert.ok(html.includes("482913"));
  assert.ok(html.includes("https://ostracon.app/auth/confirm?token_hash=abc&amp;type=magiclink"));
  assert.ok(text.includes("482913"));
  assert.ok(text.includes("https://ostracon.app/auth/confirm?token_hash=abc&type=magiclink"));
});

test("without a valid code the email is link-only, and nothing is injected", () => {
  assert.equal(isSignInCode("12345"), false);
  const { subject, html } = signInEmail({ code: "<b>1</b>", link: 'https://x.test/"><script>', siteUrl: "https://x.test" });
  assert.equal(subject, "Sign in to Ostracon");
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<b>1</b>"));
});

test("usernames", () => {
  assert.equal(usernameFormatProblem("ab"), "At least 3 characters.");
  assert.equal(usernameFormatProblem("a".repeat(31)), "30 characters at most.");
  assert.equal(usernameFormatProblem("no spaces"), "Letters, numbers and underscores only.");
  assert.equal(usernameFormatProblem("salt_and_signal"), null);
  assert.equal(usernameMessage("available", "nora"), "@nora is available.");
  assert.equal(usernameMessage("taken", "nora"), "@nora is taken. Try another.");
  assert.equal(likeExactly("salt_and%x"), "salt\\_and\\%x");
});
