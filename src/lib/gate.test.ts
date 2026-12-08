/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { gateFor, isOldEnough, parseDateOfBirth, usernameError, type GateInput } from "./gate.ts";

const yearsAgo = (n: number) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - n);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
};

const ok: GateInput = {
  hasSession: true,
  needsMfa: false,
  locked: false,
  profile: { username: "sal", account_status: "active" },
  dateOfBirth: yearsAgo(30),
  termsAccepted: true,
};

test("a complete, adult, active account with current terms gets in", () => {
  assert.equal(gateFor(ok), "app");
});

test("order: sign-in, two-step, lock, setup, age, status, terms", () => {
  assert.equal(gateFor({ ...ok, hasSession: false }), "sign-in");
  assert.equal(gateFor({ ...ok, needsMfa: true, locked: true }), "mfa");
  assert.equal(gateFor({ ...ok, locked: true, profile: null }), "lock");
  assert.equal(gateFor({ ...ok, profile: null }), "setup");
  assert.equal(gateFor({ ...ok, profile: { username: null, account_status: "active" } }), "setup");
  assert.equal(gateFor({ ...ok, dateOfBirth: null }), "setup");
  assert.equal(gateFor({ ...ok, dateOfBirth: yearsAgo(20), termsAccepted: false }), "age-restricted");
  assert.equal(gateFor({ ...ok, profile: { username: "sal", account_status: "banned" }, termsAccepted: false }), "restricted");
  assert.equal(gateFor({ ...ok, termsAccepted: false }), "accept-terms");
});

test("21 is the minimum age", () => {
  assert.equal(gateFor({ ...ok, dateOfBirth: yearsAgo(21) }), "app");
  assert.equal(gateFor({ ...ok, dateOfBirth: yearsAgo(20) }), "age-restricted");
  assert.equal(isOldEnough(yearsAgo(21)), true);
  assert.equal(isOldEnough(yearsAgo(18)), false);
  assert.equal(isOldEnough(null), false);
});

test("an ended timed suspension doesn't restrict", () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 60_000).toISOString();
  assert.equal(gateFor({ ...ok, profile: { username: "s", account_status: "suspended", suspended_until: past } }), "app");
  assert.equal(gateFor({ ...ok, profile: { username: "s", account_status: "suspended", suspended_until: future } }), "restricted");
});

test("a failed terms check lets people through, as on the web", () => {
  assert.equal(gateFor({ ...ok, termsAccepted: null }), "app");
});

test("dates of birth must be real and past", () => {
  assert.equal(parseDateOfBirth("5", "3", "1990"), "1990-03-05");
  assert.equal(parseDateOfBirth("31", "2", "1990"), null);
  assert.equal(parseDateOfBirth("1", "13", "1990"), null);
  assert.equal(parseDateOfBirth("1", "1", "1800"), null);
  assert.equal(parseDateOfBirth("1", "1", String(new Date().getFullYear() + 1)), null);
  assert.equal(parseDateOfBirth("x", "1", "1990"), null);
});

test("usernames follow the web's rules", () => {
  assert.equal(usernameError("sal_marin"), null);
  assert.ok(usernameError("ab"));
  assert.ok(usernameError("a".repeat(31)));
  assert.ok(usernameError("sal marin"));
  assert.ok(usernameError("Admin"));
  assert.ok(usernameError(""));
});
