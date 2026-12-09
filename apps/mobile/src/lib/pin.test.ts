/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_PIN_ATTEMPTS,
  NO_ATTEMPTS,
  PIN_LOCKOUT_MS,
  attemptsLeft,
  failedAttempt,
  lockoutRemaining,
  parsePinRecord,
  pinError,
  pinRecord,
  shouldLockOnResume,
} from "./pin.ts";

test("PINs are 4–6 digits and not trivial", () => {
  assert.equal(pinError("2580"), null);
  assert.equal(pinError("739154"), null);
  assert.ok(pinError("123"));
  assert.ok(pinError("1234567"));
  assert.ok(pinError("12a4"));
  assert.ok(pinError("1111"));
  assert.ok(pinError("1234"));
  assert.ok(pinError("9876"));
});

test("five wrong tries locks for a minute, then doubles", () => {
  let s = NO_ATTEMPTS;
  for (let i = 0; i < MAX_PIN_ATTEMPTS - 1; i++) s = failedAttempt(s, 0);
  assert.equal(lockoutRemaining(s, 0), 0);
  assert.equal(attemptsLeft(s), 1);
  s = failedAttempt(s, 1000);
  assert.equal(lockoutRemaining(s, 1000), PIN_LOCKOUT_MS);
  for (let i = 0; i < MAX_PIN_ATTEMPTS; i++) s = failedAttempt(s, 100_000);
  assert.equal(lockoutRemaining(s, 100_000), PIN_LOCKOUT_MS * 2);
});

test("locks again only after the grace period in the background", () => {
  assert.equal(shouldLockOnResume(null, 10_000), false);
  assert.equal(shouldLockOnResume(0, 29_000), false);
  assert.equal(shouldLockOnResume(0, 30_000), true);
});

test("stored records parse back; junk doesn't", () => {
  assert.deepEqual(parsePinRecord(pinRecord("salt", "hash")), { salt: "salt", hash: "hash" });
  assert.equal(parsePinRecord("v0:a:b"), null);
  assert.equal(parsePinRecord(null), null);
});
