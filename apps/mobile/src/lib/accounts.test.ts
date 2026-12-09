/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_ACCOUNTS,
  MAX_ACCOUNTS,
  accountLabel,
  addAccount,
  canAddAccount,
  chunkString,
  currentAccount,
  otherAccounts,
  parseAccountList,
  removeAccount,
  sessionKey,
  switchAccount,
  updateAccountProfile,
  type AccountList,
  type StoredAccount,
} from "./accounts.ts";

const acct = (n: number, lastUsedAt = n): StoredAccount => ({
  userId: `u${n}`,
  email: `u${n}@example.com`,
  username: `user${n}`,
  avatarUrl: null,
  displayName: null,
  lastUsedAt,
});

function listOf(n: number): AccountList {
  let list = EMPTY_ACCOUNTS;
  for (let i = 1; i <= n; i++) {
    const r = addAccount(list, acct(i));
    if (!r.ok) throw new Error(r.error);
    list = r.list;
  }
  return list;
}

test("adding an account makes it current", () => {
  const r = addAccount(EMPTY_ACCOUNTS, acct(1));
  if (!r.ok) throw new Error(r.error);
  assert.equal(r.added, true);
  assert.equal(r.list.currentId, "u1");
  assert.equal(currentAccount(r.list)?.username, "user1");
});

test("up to five accounts; a sixth is refused", () => {
  const five = listOf(MAX_ACCOUNTS);
  assert.equal(five.accounts.length, 5);
  assert.equal(canAddAccount(five), false);
  const r = addAccount(five, acct(6));
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /5 accounts/);
});

test("signing in again to a known account refreshes it instead of adding", () => {
  const five = listOf(5);
  const r = addAccount(five, { ...acct(2), username: "renamed" });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.added, false);
    assert.equal(r.list.accounts.length, 5);
    assert.equal(r.list.currentId, "u2");
    assert.equal(r.list.accounts.find((a) => a.userId === "u2")?.username, "renamed");
  }
});

test("switching changes current and stamps it; unknown ids do nothing", () => {
  const list = listOf(3);
  const switched = switchAccount(list, "u1", 999);
  assert.equal(switched.currentId, "u1");
  assert.equal(switched.accounts.find((a) => a.userId === "u1")?.lastUsedAt, 999);
  assert.equal(switchAccount(list, "nope"), list);
});

test("the switcher lists the others, most recent first", () => {
  const list = switchAccount(switchAccount(listOf(3), "u1", 100), "u3", 200);
  assert.deepEqual(
    otherAccounts(list).map((a) => a.userId),
    ["u1", "u2"],
  );
});

test("signing out of the current account falls back to the most recently used", () => {
  let list = listOf(3); // current u3
  list = switchAccount(list, "u1", 500);
  list = switchAccount(list, "u2", 600); // current u2, u1 most recent other
  const after = removeAccount(list, "u2");
  assert.equal(after.currentId, "u1");
  assert.equal(after.accounts.length, 2);
});

test("signing out of another account keeps the current one", () => {
  const list = listOf(3);
  const after = removeAccount(list, "u1");
  assert.equal(after.currentId, "u3");
});

test("signing out of the last account leaves none current", () => {
  const after = removeAccount(listOf(1), "u1");
  assert.equal(after.currentId, null);
  assert.equal(after.accounts.length, 0);
});

test("profile updates touch only that account", () => {
  const list = updateAccountProfile(listOf(2), "u1", { username: "sal", displayName: "Sal" });
  assert.equal(list.accounts[0].username, "sal");
  assert.equal(list.accounts[1].username, "user2");
  assert.equal(accountLabel(list.accounts[0]), "Sal · @sal");
  assert.equal(accountLabel(list.accounts[1]), "@user2");
  assert.equal(accountLabel({ username: null, displayName: null, email: "x@y.z" }), "x@y.z");
});

test("a saved list round-trips; junk is dropped; current falls back", () => {
  const list = listOf(2);
  assert.deepEqual(parseAccountList(JSON.stringify(list)), list);
  assert.deepEqual(parseAccountList("not json"), EMPTY_ACCOUNTS);
  assert.deepEqual(parseAccountList(null), EMPTY_ACCOUNTS);
  const parsed = parseAccountList(JSON.stringify({ accounts: [acct(1), { bad: true }], currentId: "gone" }));
  assert.equal(parsed.accounts.length, 1);
  assert.equal(parsed.currentId, "u1");
  const many = parseAccountList(JSON.stringify({ accounts: [1, 2, 3, 4, 5, 6, 7].map((n) => acct(n)) }));
  assert.equal(many.accounts.length, MAX_ACCOUNTS);
});

test("session keys are SecureStore-safe and chunks rejoin", () => {
  assert.equal(sessionKey("abc-123"), "ostracon.session.abc-123");
  assert.match(sessionKey("a/b:c"), /^[A-Za-z0-9._-]+$/);
  const big = "x".repeat(5000);
  const chunks = chunkString(big);
  assert.ok(chunks.every((c) => c.length <= 1800));
  assert.equal(chunks.join(""), big);
  assert.deepEqual(chunkString(""), [""]);
});
