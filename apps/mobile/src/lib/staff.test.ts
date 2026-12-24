/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { isStaffAccount } from "./staff.ts";

test("staff are admins and moderators, by the current account's own profile", () => {
  assert.equal(isStaffAccount({ id: "a", is_admin: true }, "a"), true);
  assert.equal(isStaffAccount({ id: "a", is_moderator: true }, "a"), true);
  assert.equal(isStaffAccount({ id: "a", is_admin: false, is_moderator: null }, "a"), false);
  // Mid-switch: the profile is still the last account's.
  assert.equal(isStaffAccount({ id: "a", is_admin: true }, "b"), false);
  assert.equal(isStaffAccount(null, "a"), false);
  assert.equal(isStaffAccount({ id: "a", is_admin: true }, null), false);
});
