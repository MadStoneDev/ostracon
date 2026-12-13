// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { canPostInCommunity } from "../src/community-rules.ts";

test("members post, unless the community is moderators-only", () => {
  assert.equal(canPostInCommunity({ member: true, role: "member", postPermission: "members" }), true);
  assert.equal(canPostInCommunity({ member: true, role: null, postPermission: null }), true);
  assert.equal(canPostInCommunity({ member: false, role: null, postPermission: "members" }), false);
  assert.equal(canPostInCommunity({ member: true, role: "member", postPermission: "mods" }), false);
  assert.equal(canPostInCommunity({ member: true, role: "moderator", postPermission: "mods" }), true);
  assert.equal(canPostInCommunity({ member: true, role: "admin", postPermission: "mods" }), true);
  assert.equal(canPostInCommunity({ member: false, role: "admin", postPermission: "mods" }), false);
});
