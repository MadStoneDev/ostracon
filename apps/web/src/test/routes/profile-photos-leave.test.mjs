// Run with: npm test. F.25: profile photos, the Reacted tab for visitors,
// leaving a group and the app's suspended page details.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, BANNED, fake, seed, cookieAs, req, params, json } from "../helpers.mjs";

const photos = await import("../../app/api/me/photos/route.ts");
const photo = await import("../../app/api/me/photos/[id]/route.ts");
const order = await import("../../app/api/me/photos/order/route.ts");
const theirPhotos = await import("../../app/api/users/[id]/photos/route.ts");
const reports = await import("../../app/api/reports/route.ts");
const reacted = await import("../../app/api/users/[id]/reacted/route.ts");
const leave = await import("../../app/api/conversations/[id]/leave/route.ts");
const members = await import("../../app/api/conversations/[id]/members/route.ts");
const restriction = await import("../../app/api/account/restriction/route.ts");

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const GROUP = "c0de0000-0000-4000-8000-000000000025";
const P1 = "f0f00000-0000-4000-8000-000000000001";

function addPhoto({ as = "bearer:alice", alt, bytes = PNG, type = "image/png" } = {}) {
  const form = new FormData();
  form.append("file", new File([bytes], "a.png", { type }));
  if (alt !== undefined) form.append("alt", alt);
  const headers = as?.startsWith("bearer:") ? { authorization: `Bearer tok-${as.slice(7)}` } : {};
  return photos.POST(new Request("https://ostracon.test/api/me/photos", { method: "POST", body: form, headers }));
}

beforeEach(() => {
  seed();
  fake.photoVerdict = { unchecked: false, rules: [] };
  fake.db.profile_photos = [];
  fake.db.images_moderation = [];
});

// ---------------------------------------------------------------------------
// Profile photos
// ---------------------------------------------------------------------------

test("photos: signed out is 401; suspended accounts can't add", async () => {
  assert.equal((await addPhoto({ as: null })).status, 401);
  assert.equal((await addPhoto({ as: "bearer:sam" })).status, 403);
  assert.equal(fake.uploads.length, 0);
});

test("photos: checked, stored in R2 and added with alt text, in order", async () => {
  const res = await addPhoto({ alt: "  At   the beach " });
  assert.equal(res.status, 201);
  const body = await json(res);
  assert.equal(body.photo.alt, "At the beach");
  assert.equal(body.photos.length, 1);
  assert.equal(fake.uploads[0].key, `profile-photos/${ALICE}/1-test.png`);
  assert.equal(fake.db.profile_photos[0].photo_key, `profile-photos/${ALICE}/1-test.png`);
  assert.equal(fake.db.profile_photos[0].display_order, 0);
  await addPhoto();
  assert.equal(fake.db.profile_photos[1].display_order, 1);

  const mine = await json(await photos.GET(req("GET", "/api/me/photos", { as: "bearer:alice" })));
  assert.equal(mine.max, 6);
  assert.equal(mine.photos.length, 2);
  const theirs = await json(await theirPhotos.GET(req("GET", `/api/users/${ALICE}/photos`, { as: "bearer:bob" }), params({ id: ALICE })));
  assert.equal(theirs.photos.length, 2);
});

test("photos: a refusal says which rule was broken, and nothing is stored", async () => {
  fake.photoVerdict = { unchecked: false, rules: ["minor"] };
  let res = await addPhoto();
  assert.equal(res.status, 422);
  let body = await json(res);
  assert.equal(body.code, "rejected");
  assert.deepEqual(body.rules, ["minor"]);
  assert.match(body.error, /no photos with a child in them/);
  fake.photoVerdict = { unchecked: false, rules: ["nudity", "weapon"] };
  body = await json(await addPhoto());
  assert.match(body.error, /no nudity; and no weapons aimed at people/);
  assert.equal(fake.uploads.length, 0);
  assert.equal(fake.db.profile_photos.length, 0);
  // Logged for moderators.
  assert.equal(fake.db.images_moderation.filter((r) => r.status === "rejected").length, 2);

  fake.photoVerdict = { unchecked: true, rules: [] };
  res = await addPhoto();
  assert.equal(res.status, 503);
  assert.equal((await json(res)).code, "unchecked");
});

test("photos: six at most, and the file must be an image", async () => {
  for (let i = 0; i < 6; i++) assert.equal((await addPhoto()).status, 201);
  const res = await addPhoto();
  assert.equal(res.status, 409);
  assert.equal((await json(res)).code, "limit");
  const notImage = await addPhoto({ bytes: new Uint8Array([1, 2, 3, 4]) });
  assert.equal(notImage.status, 415);
});

test("photos: alt text, order and delete, only your own", async () => {
  await addPhoto();
  await addPhoto();
  const [a, b] = fake.db.profile_photos.map((p) => p.id);

  let res = await photo.PATCH(req("PATCH", `/api/me/photos/${a}`, { as: "bearer:alice", body: { alt: "Me" } }), params({ id: a }));
  assert.equal(res.status, 200);
  assert.equal((await json(res)).photo.alt, "Me");
  res = await photo.PATCH(req("PATCH", `/api/me/photos/${a}`, { as: "bearer:bob", body: { alt: "hacked" } }), params({ id: a }));
  assert.equal(res.status, 404);
  res = await photo.PATCH(req("PATCH", `/api/me/photos/${a}`, { as: "bearer:alice", body: { alt: "x".repeat(1001) } }), params({ id: a }));
  assert.equal(res.status, 400);

  fake.rpc.reorder_profile_photos = ({ p_ids }) => {
    p_ids.forEach((id, i) => (fake.db.profile_photos.find((p) => p.id === id).display_order = i));
    return { data: null, error: null };
  };
  res = await order.PUT(req("PUT", "/api/me/photos/order", { as: "bearer:alice", body: { ids: [b, a] } }));
  assert.equal(res.status, 200);
  assert.equal(fake.rpcCalls.at(-1).name, "reorder_profile_photos");
  res = await order.PUT(req("PUT", "/api/me/photos/order", { as: "bearer:alice", body: { ids: [b] } }));
  assert.equal(res.status, 400);

  res = await photo.DELETE(req("DELETE", `/api/me/photos/${a}`, { as: "bearer:bob" }), params({ id: a }));
  assert.equal(fake.db.profile_photos.length, 2);
  res = await photo.DELETE(req("DELETE", `/api/me/photos/${a}`, { as: "bearer:alice" }), params({ id: a }));
  assert.equal(res.status, 200);
  assert.deepEqual((await json(res)).photos.map((p) => p.id), [b]);
});

test("photos: anyone can report one into the admin queue, once; not their own", async () => {
  await addPhoto();
  const id = fake.db.profile_photos[0].id;
  const send = (as, body) => reports.POST(req("POST", "/api/reports", { as, body: { type: "photo", targetId: id, ...body } }));
  assert.equal((await send("bearer:bob", { reason: "nope" })).status, 400);
  let res = await send("bearer:bob", { reason: "minor", details: "looks like a kid" });
  assert.equal(res.status, 201);
  const row = fake.db.images_moderation.find((r) => r.reported_by === BOB);
  assert.equal(row.uploaded_by, ALICE);
  assert.equal(row.risk_level, "critical");
  assert.match(row.reason, /^Profile photo: A child is in it/);
  assert.equal((await send("bearer:bob", { reason: "minor" })).status, 409);
  assert.equal((await send("bearer:alice", { reason: "other" })).status, 400);
});

// ---------------------------------------------------------------------------
// Reacted tab
// ---------------------------------------------------------------------------

test("reacted: visible to others unless they hid it; the database lists it", async () => {
  fake.rpc.reacted_posts_shown = () => ({ data: true, error: null });
  fake.rpc.profile_reacted_posts = ({ p_user_id }) => ({
    data: p_user_id === ALICE ? [{ fragment_id: P1, reaction_key: "vent.heard", reacted_at: "2026-12-10T01:02:03.000Z" }] : [],
    error: null,
  });
  let res = await reacted.GET(req("GET", `/api/users/${ALICE}/reacted`, { as: "bearer:bob" }), params({ id: ALICE }));
  assert.equal(res.status, 200);
  assert.deepEqual((await json(res)).items.map((i) => i.postId), [P1]);
  assert.equal(fake.rpcCalls.at(-1).name, "profile_reacted_posts");

  fake.rpc.reacted_posts_shown = () => ({ data: false, error: null });
  res = await reacted.GET(req("GET", `/api/users/${ALICE}/reacted`, { as: "bearer:bob" }), params({ id: ALICE }));
  assert.equal(res.status, 403);
  assert.equal((await json(res)).code, "hidden");

  // Your own always works (my_reacted_posts).
  fake.rpc.my_reacted_posts = () => ({ data: [], error: null });
  res = await reacted.GET(req("GET", `/api/users/${ALICE}/reacted`, { as: "bearer:alice" }), params({ id: ALICE }));
  assert.equal(res.status, 200);
  assert.equal(fake.rpcCalls.at(-1).name, "my_reacted_posts");
});

// ---------------------------------------------------------------------------
// Leaving a group
// ---------------------------------------------------------------------------

test("leave: runs leave_group as you; the database's refusals become clear errors", async () => {
  fake.rpc.leave_group = ({ p_conversation_id }, uid) =>
    uid === ALICE && p_conversation_id === GROUP
      ? { data: true, error: null }
      : { data: null, error: { code: "22023", message: "Only group chats can be left" } };
  let res = await leave.POST(req("POST", `/api/conversations/${GROUP}/leave`, { as: "bearer:alice" }), params({ id: GROUP }));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { left: true });
  res = await leave.POST(req("POST", `/api/conversations/${GROUP}/leave`, { as: "bearer:bob" }), params({ id: GROUP }));
  assert.equal(res.status, 400);
  assert.match((await json(res)).error, /Only group chats/);
  fake.rpc.leave_group = () => ({ data: null, error: { code: "P0002", message: "Conversation not found" } });
  res = await leave.POST(req("POST", `/api/conversations/${GROUP}/leave`, { as: "bearer:alice" }), params({ id: GROUP }));
  assert.equal(res.status, 404);
  assert.equal((await leave.POST(req("POST", "/api/conversations/x/leave", { as: "bearer:alice" }), params({ id: "x" }))).status, 404);
});

test("leave: the web's Leave group action runs the same code", async () => {
  const actions = await import("../../actions/conversation-actions.ts");
  fake.rpc.leave_group = () => ({ data: true, error: null });
  cookieAs(ALICE);
  assert.deepEqual(await actions.leaveGroupChat(GROUP), { success: true });
  cookieAs(null);
  assert.equal((await actions.leaveGroupChat(GROUP)).success, false);
});

test("invite: someone who left comes back pending and gets the invite push", async () => {
  fake.rpc.invite_to_group = () => ({ data: "pending", error: null });
  const res = await members.POST(
    req("POST", `/api/conversations/${GROUP}/members`, { as: "bearer:alice", body: { userId: BOB } }),
    params({ id: GROUP }),
  );
  assert.equal(res.status, 201);
  assert.deepEqual(await json(res), { status: "pending" });
  await Promise.all(fake.afters.map((f) => (typeof f === "function" ? f() : f)));
  assert.deepEqual(fake.pushes.at(-1), { kind: "group_invites", args: [ALICE, GROUP, BOB] });
  assert.equal(
    (await members.POST(req("POST", `/api/conversations/${GROUP}/members`, { as: "bearer:alice", body: { userId: "x" } }), params({ id: GROUP }))).status,
    400,
  );
});

test("add people: the database's refusals come back as 400 and 403 with its words", async () => {
  fake.rpc.invite_to_group = () => ({
    data: null,
    error: { code: "22023", message: "This group is full: a group holds up to 50 people" },
  });
  let res = await members.POST(
    req("POST", `/api/conversations/${GROUP}/members`, { as: "bearer:alice", body: { userId: BOB } }),
    params({ id: GROUP }),
  );
  assert.equal(res.status, 400);
  assert.match((await json(res)).error, /50 people/);
  fake.rpc.invite_to_group = () => ({
    data: null,
    error: { code: "42501", message: "Message blocked: a block is in effect with this user" },
  });
  res = await members.POST(
    req("POST", `/api/conversations/${GROUP}/members`, { as: "bearer:alice", body: { userId: BOB } }),
    params({ id: GROUP }),
  );
  assert.equal(res.status, 403);
  fake.rpc.invite_to_group = () => ({ data: null, error: { code: "P0002", message: "Conversation not found" } });
  res = await members.POST(
    req("POST", `/api/conversations/${GROUP}/members`, { as: "bearer:alice", body: { userId: BOB } }),
    params({ id: GROUP }),
  );
  assert.equal(res.status, 404);
});

test("add people: the web's action invites each person and says who couldn't be", async () => {
  const actions = await import("../../actions/conversation-actions.ts");
  fake.rpc.invite_to_group = (args) =>
    args.p_user_id === SAM
      ? { data: null, error: { code: "42501", message: "This user isn't accepting messages" } }
      : { data: "pending", error: null };
  cookieAs(ALICE);
  const result = await actions.inviteToGroupChat(GROUP, [BOB, SAM, BOB]);
  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    invited: [BOB],
    refused: [{ userId: SAM, error: "This user isn't accepting messages" }],
  });
  assert.equal((await actions.inviteToGroupChat(GROUP, [])).success, false);
  cookieAs(null);
  assert.equal((await actions.inviteToGroupChat(GROUP, [BOB])).success, false);
});

// ---------------------------------------------------------------------------
// The app's suspended page
// ---------------------------------------------------------------------------

test("restriction: a suspended or banned account reads its rule and the moderator's note", async () => {
  fake.db.moderation_audit_log = [
    { target_type: "user", target_id: SAM, action: "user.suspended", reason: " Please be kind. ", metadata: { rule: "Be kind" }, created_at: "2026-12-01T00:00:00Z" },
  ];
  let res = await restriction.GET(req("GET", "/api/account/restriction", { as: "bearer:sam" }));
  assert.equal(res.status, 200);
  let body = await json(res);
  assert.equal(body.status, "suspended");
  assert.equal(body.rule, "Be kind");
  assert.equal(body.note, "Please be kind.");
  assert.ok(body.until);

  res = await restriction.GET(req("GET", "/api/account/restriction", { as: "bearer:ban" }));
  body = await json(res);
  assert.equal(body.status, "banned");
  assert.equal(body.rule, null);

  body = await json(await restriction.GET(req("GET", "/api/account/restriction", { as: "bearer:alice" })));
  assert.deepEqual(body, { status: "active", until: null, rule: null, note: null, since: null });
  assert.equal((await restriction.GET(req("GET", "/api/account/restriction"))).status, 401);
  void BANNED;
});
