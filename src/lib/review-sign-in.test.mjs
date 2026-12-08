// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { isReviewEmail, reviewSignInConfig, sameCode } from "./review-sign-in.ts";

const quiet = (fn) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
};

test("review sign-in: off unless both the email and a 6-digit code are set", () => {
  assert.equal(reviewSignInConfig(undefined, undefined), null);
  assert.equal(reviewSignInConfig("review@ostracon.app", undefined), null);
  assert.equal(reviewSignInConfig(undefined, "123456"), null);
  assert.equal(reviewSignInConfig("", "123456"), null);
  assert.equal(quiet(() => reviewSignInConfig("review@ostracon.app", "12345")), null);
  assert.equal(quiet(() => reviewSignInConfig("not-an-email", "123456")), null);
  assert.deepEqual(reviewSignInConfig(" Review@Ostracon.app ", " 246810 "), { email: "review@ostracon.app", code: "246810" });
});

test("review sign-in: only that email", () => {
  const config = reviewSignInConfig("review@ostracon.app", "246810");
  assert.equal(isReviewEmail(config, "review@ostracon.app"), true);
  assert.equal(isReviewEmail(config, "someone@ostracon.app"), false);
  assert.equal(isReviewEmail(null, "review@ostracon.app"), false);
});

test("codes compare exactly", () => {
  assert.equal(sameCode("246810", "246810"), true);
  assert.equal(sameCode("246810", "246811"), false);
  assert.equal(sameCode("246810", "24681"), false);
});
