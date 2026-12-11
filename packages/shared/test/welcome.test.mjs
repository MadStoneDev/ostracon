// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  welcomeCommunityMeta,
  welcomeDoneLabel,
  welcomeJoinLabel,
  welcomePersonMeta,
  welcomeTitle,
} from "../src/welcome.ts";

test("welcome: title and the main button", () => {
  assert.equal(welcomeTitle("Sal"), "Welcome, Sal.");
  assert.equal(welcomeTitle(" "), "Welcome.");
  assert.equal(welcomeDoneLabel(0), "Go to Discover");
  assert.equal(welcomeDoneLabel(2), "Go to your feed");
});

test("welcome: rows", () => {
  assert.equal(welcomeCommunityMeta({ memberCount: 3200, joinType: "open" }), "3.2k members");
  assert.equal(welcomeCommunityMeta({ memberCount: 1, joinType: "approval_required" }), "1 member · asks to join");
  assert.equal(welcomePersonMeta({ bio: "\nWrites about night shifts\nmore", recentPosts: 2 }), "Writes about night shifts");
  assert.equal(welcomePersonMeta({ bio: null, recentPosts: 9 }), "Posts most days");
  assert.equal(welcomePersonMeta({ bio: "", recentPosts: 1 }), "1 post this week");
  assert.equal(welcomeJoinLabel("open", "none"), "Join");
  assert.equal(welcomeJoinLabel("approval_required", "none"), "Request");
  assert.equal(welcomeJoinLabel("approval_required", "requested"), "Requested");
  assert.equal(welcomeJoinLabel("open", "joined"), "Joined");
});
