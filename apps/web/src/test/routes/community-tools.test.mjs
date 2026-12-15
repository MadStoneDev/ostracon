// Run with: npm test. F.28: starting and running communities from the app.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, fake, seed, req, params, json } from "../helpers.mjs";

const create = await import("../../app/api/communities/route.ts");
const one = await import("../../app/api/communities/[name]/route.ts");
const reports = await import("../../app/api/communities/[name]/reports/route.ts");
const resolve = await import("../../app/api/communities/[name]/reports/[kind]/[id]/resolve/route.ts");
const removePost = await import("../../app/api/communities/[name]/posts/[id]/remove/route.ts");
const removeComment = await import("../../app/api/communities/[name]/comments/[id]/remove/route.ts");
const analytics = await import("../../app/api/communities/[name]/analytics/route.ts");
const members = await import("../../app/api/communities/[name]/members/[userId]/route.ts");

const C = "c0c0c0c0-0000-4000-8000-000000000001";
const OTHER = "c0c0c0c0-0000-4000-8000-000000000002";
const P = "f0f0f0f0-0000-4000-8000-000000000001";
const P2 = "f0f0f0f0-0000-4000-8000-000000000002";
const CM = "e0e0e0e0-0000-4000-8000-000000000001";
const R1 = "d0d0d0d0-0000-4000-8000-000000000001";
const R2 = "d0d0d0d0-0000-4000-8000-000000000002";
const avatarOf = (id) => `https://cdn.test/ostracon-avatars/avatars/${id}/1-x.png`;
const coverOf = (id) => `https://cdn.test/ostracon-images/covers/${id}/1-x.png`;

beforeEach(() => {
  seed();
  // Bob owns "night"; Alice moderates it. "other" is someone else's.
  fake.db.communities = [
    { id: C, name: "night", display_name: "Night", created_by: BOB, join_type: "open", post_permission: "members", member_count: 2, avatar_url: null, cover_url: null, rules: [] },
    { id: OTHER, name: "other", display_name: "Other", created_by: SAM, join_type: "open", member_count: 1 },
  ];
  fake.db.community_members = [
    { community_id: C, user_id: BOB, role: "admin" },
    { community_id: C, user_id: ALICE, role: "moderator" },
  ];
  fake.db.fragments = [
    { id: P, user_id: SAM, community_id: C, deleted_at: null, is_draft: false, published_at: "2026-12-01T00:00:00Z", profiles: { username: "sam", display_name: null } },
    { id: P2, user_id: SAM, community_id: OTHER, deleted_at: null, is_draft: false, published_at: "2026-12-01T00:00:00Z", profiles: { username: "sam", display_name: null } },
  ];
  fake.db.fragment_comments = [{ id: CM, user_id: SAM, fragment_id: P, deleted_at: null }];
  fake.db.posts_moderation = [{ id: R1, post_id: P, comment_id: CM, community_id: C, reason: "Spam", risk_level: "medium", status: "pending", created_at: "2026-12-02T00:00:00Z" }];
  fake.db.fragment_flags = [{ id: R2, fragment_id: P, community_id: C, reason: "spam", details: "Lots of links", status: "pending", created_at: "2026-12-03T00:00:00Z" }];
  fake.db.notifications = [];
  fake.db.moderation_audit_log = [];
});

const post = (path, body, as) => req("POST", path, { as, body: body ?? {} });

// ---------------------------------------------------------------------------
// POST /api/communities
// ---------------------------------------------------------------------------

test("create: signed out 401; suspended 403", async () => {
  assert.equal((await create.POST(post("/api/communities", { name: "quiet", displayName: "Quiet" }))).status, 401);
  assert.equal((await create.POST(post("/api/communities", { name: "quiet", displayName: "Quiet" }, "bearer:sam"))).status, 403);
});

test("create: everything the web form has, from the app; the creator is its owner and an admin", async () => {
  const res = await create.POST(
    post(
      "/api/communities",
      {
        name: "quiet-hours",
        displayName: " Quiet hours ",
        description: "For after midnight",
        category: "venting",
        joinType: "approval_required",
        rules: [{ title: "Be kind", description: "Always" }, { title: "No description", description: "" }],
        avatarUrl: avatarOf(ALICE),
        coverUrl: coverOf(ALICE),
      },
      "bearer:alice",
    ),
  );
  assert.equal(res.status, 201);
  const body = await json(res);
  assert.equal(body.name, "quiet-hours");
  assert.equal(body.display_name, "Quiet hours");
  assert.equal(body.join_type, "approval_required");
  assert.equal(body.category, "venting");
  assert.deepEqual(body.rules, [{ title: "Be kind", description: "Always" }]);
  assert.equal(body.avatar_url, avatarOf(ALICE));
  assert.equal(body.cover_url, coverOf(ALICE));
  assert.equal(body.created_by, ALICE);
  assert.ok(fake.db.community_members.some((m) => m.community_id === body.id && m.user_id === ALICE && m.role === "admin"));
});

test("create: bad names, reserved names, taken names and someone else's images are refused", async () => {
  const send = (b) => create.POST(post("/api/communities", { displayName: "X", ...b }, "bearer:alice"));
  assert.equal((await send({ name: "No Caps" })).status, 400);
  assert.match((await json(await send({ name: "admin" }))).error, /reserved/);
  assert.equal((await send({ name: "night" })).status, 409);
  assert.equal((await send({ name: "fine-name", joinType: "paid" })).status, 400);
  const res = await send({ name: "fine-name", avatarUrl: avatarOf(BOB) });
  assert.equal(res.status, 400);
  assert.match((await json(res)).error, /image you uploaded/);
  assert.equal((await send({ name: "fine-name", coverUrl: "https://evil.test/x.png" })).status, 400);
  assert.equal(fake.db.communities.length, 2);
});

// ---------------------------------------------------------------------------
// PATCH /api/communities/:name
// ---------------------------------------------------------------------------

test("settings: a moderator saves text, rules and images; members can't", async () => {
  let res = await one.PATCH(
    req("PATCH", "/api/communities/night", {
      as: "bearer:alice",
      body: { display_name: "Night owls", join_type: "approval_required", post_permission: "mods", is_nsfw: false, rules: [{ title: "Quiet", description: "Please" }], avatar_url: avatarOf(ALICE) },
    }),
    params({ name: "night" }),
  );
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.display_name, "Night owls");
  assert.equal(body.post_permission, "mods");
  assert.equal(body.avatar_url, avatarOf(ALICE));
  // The image already set counts as unchanged, even for another moderator.
  fake.db.community_members.push({ community_id: C, user_id: SAM, role: "member" });
  res = await one.PATCH(req("PATCH", "/api/communities/night", { as: "bearer:bob", body: { avatar_url: avatarOf(ALICE), description: "x" } }), params({ name: "night" }));
  assert.equal(res.status, 200);
  res = await one.PATCH(req("PATCH", "/api/communities/night", { as: "bearer:bob", body: { cover_url: coverOf(ALICE) } }), params({ name: "night" }));
  assert.equal(res.status, 400);
});

test("settings: not a moderator 403; unknown 404; bad values 400", async () => {
  // Sam, active again, is no one in "night".
  Object.assign(fake.db.profiles.find((p) => p.id === SAM), { account_status: "active", suspended_until: null });
  let res = await one.PATCH(req("PATCH", "/api/communities/night", { as: "bearer:sam", body: { description: "mine now" } }), params({ name: "night" }));
  assert.equal(res.status, 403);
  res = await one.PATCH(req("PATCH", "/api/communities/nope", { as: "bearer:alice", body: { description: "x" } }), params({ name: "nope" }));
  assert.equal(res.status, 404);
  res = await one.PATCH(req("PATCH", "/api/communities/night", { as: "bearer:alice", body: { join_type: "paid" } }), params({ name: "night" }));
  assert.equal(res.status, 400);
  res = await one.PATCH(req("PATCH", "/api/communities/night", { as: "bearer:alice", body: { rules: "be nice" } }), params({ name: "night" }));
  assert.equal(res.status, 400);
});

test("members: a role that isn't one is refused", async () => {
  fake.db.community_members.push({ community_id: C, user_id: SAM, role: "member" });
  const res = await members.PATCH(
    req("PATCH", `/api/communities/night/members/${SAM}`, { as: "bearer:bob", body: { role: "owner" } }),
    params({ name: "night", userId: SAM }),
  );
  assert.equal(res.status, 400);
  assert.equal(fake.db.community_members.find((m) => m.user_id === SAM).role, "member");
});

// ---------------------------------------------------------------------------
// The queue, removals and analytics
// ---------------------------------------------------------------------------

test("queue: moderators see the community's reports, newest first, comment reports marked", async () => {
  const res = await reports.GET(req("GET", "/api/communities/night/reports", { as: "bearer:alice" }), params({ name: "night" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.deepEqual(body.reports.map((r) => [r.kind, r.id]), [["post", R2], ["auto", R1]]);
  assert.equal(body.reports[1].commentId, CM);
  assert.equal(body.reports[1].title, "Comment reported");
  // The owner too, even without a moderator role.
  fake.db.community_members = fake.db.community_members.filter((m) => m.user_id !== BOB);
  assert.equal((await reports.GET(req("GET", "/api/communities/night/reports", { as: "bearer:bob" }), params({ name: "night" }))).status, 200);
});

test("queue: members and strangers get 403", async () => {
  fake.db.community_members.push({ community_id: OTHER, user_id: ALICE, role: "member" });
  const res = await reports.GET(req("GET", "/api/communities/other/reports", { as: "bearer:alice" }), params({ name: "other" }));
  assert.equal(res.status, 403);
});

test("resolve: closes the community's report with a note; another community's is 404", async () => {
  let res = await resolve.POST(post(`/api/communities/night/reports/post/${R2}/resolve`, { note: "Fine" }, "bearer:alice"), params({ name: "night", kind: "post", id: R2 }));
  assert.equal(res.status, 200);
  const row = fake.db.fragment_flags[0];
  assert.equal(row.status, "resolved");
  assert.equal(row.resolved_by, ALICE);
  assert.equal(row.admin_notes, "Fine");
  assert.equal(fake.db.moderation_audit_log[0].action, "community_report.resolve.post");
  res = await resolve.POST(post(`/api/communities/night/reports/post/${R2}/resolve`, {}, "bearer:alice"), params({ name: "night", kind: "post", id: R2 }));
  assert.equal(res.status, 409);
  fake.db.fragment_flags.push({ id: "d0d0d0d0-0000-4000-8000-000000000009", fragment_id: P2, community_id: OTHER, status: "pending" });
  res = await resolve.POST(post("/api/communities/night/reports/post/x/resolve", {}, "bearer:alice"), params({ name: "night", kind: "post", id: "d0d0d0d0-0000-4000-8000-000000000009" }));
  assert.equal(res.status, 404);
  res = await resolve.POST(post("/x", {}, "bearer:alice"), params({ name: "night", kind: "image", id: R1 }));
  assert.equal(res.status, 404);
});

test("remove post: taken down, its reports here closed, the author told, logged", async () => {
  const res = await removePost.POST(post(`/api/communities/night/posts/${P}/remove`, { reason: "Off topic" }, "bearer:alice"), params({ name: "night", id: P }));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { removed: true, resolved: 2 });
  assert.ok(fake.db.fragments.find((f) => f.id === P).deleted_at);
  assert.equal(fake.db.fragment_flags[0].status, "resolved");
  assert.deepEqual(fake.db.notifications.map((n) => [n.user_id, n.type]), [[SAM, "moderation_action"]]);
  assert.equal(fake.db.moderation_audit_log[0].action, "community.post.remove");
  // Gone now: a second removal is 404.
  assert.equal((await removePost.POST(post("/x", {}, "bearer:alice"), params({ name: "night", id: P }))).status, 404);
});

test("remove post: not a post in this community, or not a moderator: refused", async () => {
  assert.equal((await removePost.POST(post("/x", {}, "bearer:alice"), params({ name: "night", id: P2 }))).status, 404);
  fake.db.community_members.push({ community_id: OTHER, user_id: ALICE, role: "member" });
  assert.equal((await removePost.POST(post("/x", {}, "bearer:alice"), params({ name: "other", id: P2 }))).status, 403);
  assert.equal(fake.db.fragments.find((f) => f.id === P2).deleted_at, null);
  // A body that isn't JSON is refused before anything happens.
  const raw = req("POST", "/x", { as: "bearer:alice", raw: "reason=x", headers: { "content-type": "application/x-www-form-urlencoded" } });
  assert.equal((await removePost.POST(raw, params({ name: "night", id: P }))).status, 415);
});

test("remove comment: taken down and its report closed", async () => {
  const res = await removeComment.POST(post(`/api/communities/night/comments/${CM}/remove`, {}, "bearer:bob"), params({ name: "night", id: CM }));
  assert.equal(res.status, 200);
  assert.ok(fake.db.fragment_comments[0].deleted_at);
  assert.equal(fake.db.posts_moderation[0].status, "resolved");
  assert.equal(fake.db.notifications[0].user_id, SAM);
  // A comment on another community's post: 404.
  fake.db.fragment_comments.push({ id: "e0e0e0e0-0000-4000-8000-000000000002", user_id: SAM, fragment_id: P2, deleted_at: null });
  assert.equal(
    (await removeComment.POST(post("/x", {}, "bearer:bob"), params({ name: "night", id: "e0e0e0e0-0000-4000-8000-000000000002" }))).status,
    404,
  );
});

test("analytics: moderators only", async () => {
  let res = await analytics.GET(req("GET", "/api/communities/night/analytics", { as: "bearer:alice" }), params({ name: "night" }));
  assert.equal(res.status, 200);
  const { analytics: a } = await json(res);
  assert.equal(a.members, 2);
  assert.equal(a.posts, 1);
  assert.deepEqual(a.topContributors.map((t) => [t.username, t.posts]), [["sam", 1]]);
  assert.equal(a.engagementRate, "0.0%");
  fake.db.community_members.push({ community_id: OTHER, user_id: ALICE, role: "member" });
  res = await analytics.GET(req("GET", "/api/communities/other/analytics", { as: "bearer:alice" }), params({ name: "other" }));
  assert.equal(res.status, 403);
});

test("delete: admins only", async () => {
  let res = await one.DELETE(req("DELETE", "/api/communities/night", { as: "bearer:alice" }), params({ name: "night" }));
  assert.equal(res.status, 403);
  res = await one.DELETE(req("DELETE", "/api/communities/night", { as: "bearer:bob" }), params({ name: "night" }));
  assert.equal(res.status, 200);
  assert.equal(fake.db.communities.some((c) => c.id === C), false);
});
