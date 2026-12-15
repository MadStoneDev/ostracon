// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  canManageCommunity,
  checkCommunityFields,
  cleanCommunityRules,
  communityNameProblem,
  communityReportTitle,
  engagementRate,
  memberActions,
  sanitizeCommunityName,
  sortCommunityReports,
  topContributors,
  COMMUNITY_RULES_MAX,
} from "../src/community-admin.ts";

test("URL names: typed names become slugs; bad and reserved ones are refused", () => {
  assert.equal(sanitizeCommunityName("  Night Shift!! Crew "), "night-shift-crew");
  assert.equal(sanitizeCommunityName("--a  b--"), "a-b");
  assert.equal(communityNameProblem("night-shift"), null);
  assert.match(communityNameProblem(""), /required/);
  assert.match(communityNameProblem("ab"), /at least 3/);
  assert.match(communityNameProblem("Night"), /lowercase/);
  assert.match(communityNameProblem("-night"), /hyphen/);
  assert.match(communityNameProblem("a--b"), /consecutive/);
  assert.match(communityNameProblem("x".repeat(51)), /50/);
  assert.match(communityNameProblem("admin"), /reserved/);
});

test("rules: blank ones dropped, long ones and too many refused", () => {
  assert.deepEqual(cleanCommunityRules([{ title: " Be kind ", description: " Always " }, { title: "Only a title", description: "" }, "x"]), {
    ok: true,
    rules: [{ title: "Be kind", description: "Always" }],
  });
  assert.equal(cleanCommunityRules("nope").ok, false);
  assert.equal(cleanCommunityRules([{ title: "t".repeat(101), description: "d" }]).ok, false);
  assert.equal(cleanCommunityRules([{ title: "t", description: "d".repeat(501) }]).ok, false);
  const many = Array.from({ length: COMMUNITY_RULES_MAX + 1 }, (_, i) => ({ title: `R${i}`, description: "d" }));
  assert.equal(cleanCommunityRules(many).ok, false);
});

test("fields: only the given ones are checked", () => {
  assert.deepEqual(checkCommunityFields({}), { ok: true, fields: {} });
  assert.deepEqual(checkCommunityFields({ displayName: " Night ", description: "  ", category: "", joinType: "approval_required", postPermission: "mods" }), {
    ok: true,
    fields: { displayName: "Night", description: null, category: null, joinType: "approval_required", postPermission: "mods" },
  });
  assert.equal(checkCommunityFields({ displayName: "" }).ok, false);
  assert.equal(checkCommunityFields({ category: "gardening" }).ok, false);
  assert.equal(checkCommunityFields({ joinType: "paid" }).ok, false);
  assert.equal(checkCommunityFields({ postPermission: "everyone" }).ok, false);
  assert.equal(checkCommunityFields({ description: "d".repeat(501) }).ok, false);
});

test("members: the owner does anything; admins not to admins; moderators remove and ban members", () => {
  const owner = { viewerId: "o", ownerId: "o", viewerRole: "admin" };
  assert.deepEqual(memberActions({ ...owner, targetId: "m", targetRole: "member" }), { roles: ["moderator", "admin"], remove: true, ban: true, transfer: false });
  assert.deepEqual(memberActions({ ...owner, targetId: "a", targetRole: "admin" }), { roles: ["member", "moderator"], remove: true, ban: true, transfer: true });
  const admin = { viewerId: "a", ownerId: "o", viewerRole: "admin" };
  assert.deepEqual(memberActions({ ...admin, targetId: "m", targetRole: "member" }), { roles: ["moderator"], remove: true, ban: true, transfer: false });
  assert.deepEqual(memberActions({ ...admin, targetId: "a2", targetRole: "admin" }).roles, []);
  const mod = { viewerId: "d", ownerId: "o", viewerRole: "moderator" };
  assert.deepEqual(memberActions({ ...mod, targetId: "m", targetRole: "member" }), { roles: [], remove: true, ban: true, transfer: false });
  assert.deepEqual(memberActions({ ...mod, targetId: "a", targetRole: "admin" }), { roles: [], remove: false, ban: false, transfer: false });
  // Nobody acts on the owner or on themselves; members do nothing.
  assert.deepEqual(memberActions({ ...admin, targetId: "o", targetRole: "admin" }).remove, false);
  assert.deepEqual(memberActions({ ...admin, targetId: "a", targetRole: "admin" }).remove, false);
  assert.deepEqual(memberActions({ viewerId: "x", ownerId: "o", viewerRole: "member", targetId: "m", targetRole: "member" }).ban, false);
});

test("who manages a community", () => {
  assert.equal(canManageCommunity({ viewerId: "x", role: "moderator", ownerId: "o" }), true);
  assert.equal(canManageCommunity({ viewerId: "o", role: null, ownerId: "o" }), true);
  assert.equal(canManageCommunity({ viewerId: "x", role: "member", ownerId: "o" }), false);
});

test("queue: titles and newest first", () => {
  assert.equal(communityReportTitle("post", null, false), "Post reported");
  assert.equal(communityReportTitle("auto", "high", false), "Auto-flag · risk high");
  assert.equal(communityReportTitle("auto", "medium", true), "Comment reported");
  const rows = [{ id: "1", createdAt: "2026-01-01" }, { id: "2", createdAt: "2026-03-01" }, { id: "3", createdAt: null }];
  assert.deepEqual(sortCommunityReports(rows).map((r) => r.id), ["2", "1", "3"]);
});

test("analytics: engagement rate and top contributors", () => {
  assert.equal(engagementRate(0, 5, 5), "0%");
  assert.equal(engagementRate(4, 3, 2), "125.0%");
  const p = (userId) => ({ userId, name: userId, username: userId });
  assert.deepEqual(topContributors([p("a"), p("b"), p("b"), p("c"), p("b"), p("a")]).map((x) => [x.userId, x.posts]), [["b", 3], ["a", 2], ["c", 1]]);
  assert.equal(topContributors(["a", "b", "c", "d", "e", "f"].map(p)).length, 5);
});
