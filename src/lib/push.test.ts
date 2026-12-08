/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { badgeCount, parsePushData, parseRegistered, registrationPlan, tapAction } from "./push.ts";

const A = "123e4567-e89b-42d3-a456-426614174000";
const B = "223e4567-e89b-42d3-a456-426614174000";
const C = "323e4567-e89b-42d3-a456-426614174000";

test("push data needs an on-site path; the account id must look like one", () => {
  assert.deepEqual(parsePushData({ url: "/messages/x", userId: A, category: "message" }), { url: "/messages/x", userId: A, category: "message" });
  assert.equal(parsePushData({ url: "https://evil.example" }), null);
  assert.equal(parsePushData(null), null);
  assert.equal(parsePushData({ url: "/", userId: "nope" })?.userId, null);
});

test("tapping a push for another signed-in account switches to it first", () => {
  const d = (userId: string | null) => ({ url: "/post/1", userId, category: null });
  assert.deepEqual(tapAction(d(A), A, [A, B]), { kind: "open", url: "/post/1" });
  assert.deepEqual(tapAction(d(B), A, [A, B]), { kind: "switch", userId: B, url: "/post/1" });
  assert.deepEqual(tapAction(d(C), A, [A, B]), { kind: "ignore" }, "signed out here: don't open their stuff");
  assert.deepEqual(tapAction(d(null), A, [A]), { kind: "open", url: "/post/1" });
  assert.deepEqual(tapAction(null, A, [A]), { kind: "ignore" });
});

test("every signed-in account is registered; signed-out ones are removed", () => {
  assert.deepEqual(registrationPlan([A, B], { token: "t1", userIds: [A, C] }, "t1"), { register: [A, B], unregister: [{ token: "t1", userId: C }] });
  assert.deepEqual(registrationPlan([A], { token: "old", userIds: [A] }, "new"), { register: [A], unregister: [{ token: "old", userId: A }] }, "token changed");
  assert.deepEqual(registrationPlan([A], { token: null, userIds: [] }, "t"), { register: [A], unregister: [] });
  assert.deepEqual(parseRegistered("garbage"), { token: null, userIds: [] });
  assert.deepEqual(parseRegistered(JSON.stringify({ token: "t", userIds: [A, 3] })), { token: "t", userIds: [A] });
});

test("badge counts this account's unread", () => {
  assert.equal(badgeCount({ notifications: 3, messages: 2 }), 5);
  assert.equal(badgeCount({ notifications: -1, messages: 0 }), 0);
  assert.equal(badgeCount({ notifications: 5000, messages: 0 }), 999);
});
