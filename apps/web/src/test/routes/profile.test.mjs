// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, NEW, fake, seed, cookieAs, exhaust, req, json } from "../helpers.mjs";

const setup = await import("../../app/api/profile/setup/route.ts");
const profile = await import("../../app/api/profile/route.ts");

const doSetup = (body, opts = {}) => setup.POST(req("POST", "/api/profile/setup", { body, ...opts }));
const edit = (body, opts = {}) => profile.PATCH(req("PATCH", "/api/profile", { body, ...opts }));

const good = { username: "newbie", displayName: "New Person", dateOfBirth: "1995-05-05", bio: "<b>Hi</b> there", acceptedTerms: true };

beforeEach(() => {
  seed();
  fake.rpc.accept_terms = () => ({ data: null, error: null });
});

test("signed out: 401", async () => {
  assert.equal((await doSetup(good)).status, 401);
  assert.equal((await edit({ bio: "x" })).status, 401);
});

test("setup with Bearer: profile, display name, terms and date of birth", async () => {
  const res = await doSetup(good, { as: "bearer:new" });
  assert.equal(res.status, 201);
  assert.deepEqual((await json(res)).profile, { id: NEW, username: "newbie", displayName: "New Person", bio: "Hi there" });
  const row = fake.db.profiles.find((p) => p.id === NEW);
  assert.equal(row.username, "newbie");
  assert.equal(row.display_name, "New Person");
  assert.equal(fake.db.profile_private.find((p) => p.user_id === NEW).date_of_birth, "1995-05-05");
  assert.ok(fake.rpcCalls.some((c) => c.name === "accept_terms" && c.uid === NEW));
});

test("setup with the cookie", async () => {
  cookieAs(NEW);
  assert.equal((await doSetup({ ...good, displayName: undefined })).status, 201);
});

test("setup: reserved and taken usernames are checked on the server", async () => {
  let res = await doSetup({ ...good, username: "admin" }, { as: "bearer:new" });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).code, "reserved");
  res = await doSetup({ ...good, username: "ALICE" }, { as: "bearer:new" });
  assert.equal(res.status, 409);
  assert.equal((await json(res)).code, "taken");
  assert.equal((await doSetup({ ...good, username: "a b" }, { as: "bearer:new" })).status, 400);
});

test("setup: under 21, no terms, bad date, moderated display name", async () => {
  let res = await doSetup({ ...good, dateOfBirth: `${new Date().getFullYear() - 18}-01-01` }, { as: "bearer:new" });
  assert.equal(res.status, 403);
  assert.deepEqual(await json(res), { error: "Ostracon is for people 21 and over.", underAge: true, code: "age_restricted" });
  assert.equal((await doSetup({ ...good, acceptedTerms: "yes" }, { as: "bearer:new" })).status, 400);
  assert.equal((await doSetup({ ...good, dateOfBirth: "05/05/1995" }, { as: "bearer:new" })).status, 400);
  assert.equal((await doSetup({ ...good, displayName: "<i>x</i>" }, { as: "bearer:new" })).status, 400);
  assert.equal((await doSetup({ ...good, displayName: "x".repeat(41) }, { as: "bearer:new" })).status, 400);
  assert.ok(!fake.db.profiles.some((p) => p.id === NEW));
});

test("setup: an account that's already set up gets 409", async () => {
  const res = await doSetup(good, { as: "bearer:alice" });
  assert.equal(res.status, 409);
  assert.equal((await json(res)).code, "already_set_up");
});

test("edit with Bearer: display name, bio, own avatar; null clears", async () => {
  const avatar = `https://cdn.test/ostracon-avatars/avatars/${ALICE}/1-x.png`;
  let res = await edit(
    { displayName: "  Alice  B ", bio: "<script>x</script>**quiet**\n\n\n![me](https://e.test/a.png)", avatarUrl: avatar },
    { as: "bearer:alice" },
  );
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.deepEqual(body.updated, ["displayName", "bio", "avatarUrl"]);
  // The saved profile comes back, so the app and web show it straight away.
  assert.equal(body.profile.bio, "**quiet**\n\nme");
  assert.equal(body.profile.avatarUrl, avatar);
  assert.equal(body.profile.displayName, "Alice B");
  const row = fake.db.profiles.find((p) => p.id === ALICE);
  assert.equal(row.display_name, "Alice B");
  assert.equal(row.bio, "**quiet**\n\nme");
  assert.equal(row.avatar_url, avatar);

  res = await edit({ displayName: null, avatarUrl: null }, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.equal(row.display_name, null);
  assert.equal(row.avatar_url, null);
});

test("edit with the cookie", async () => {
  cookieAs(BOB);
  assert.equal((await edit({ bio: "hello" })).status, 200);
  assert.equal(fake.db.profiles.find((p) => p.id === BOB).bio, "hello");
});

test("another user's data: someone else's upload can't be your avatar; edits touch only you", async () => {
  const bobs = `https://cdn.test/ostracon-avatars/avatars/${BOB}/1-x.png`;
  let res = await edit({ avatarUrl: bobs }, { as: "bearer:alice" });
  assert.equal(res.status, 400);
  res = await edit({ avatarUrl: "https://evil.test/x.png" }, { as: "bearer:alice" });
  assert.equal(res.status, 400);
  await edit({ bio: "mine", id: BOB }, { as: "bearer:alice" });
  assert.equal(fake.db.profiles.find((p) => p.id === BOB).bio, null);
});

test("edit: the avatar already on the profile counts as unchanged, wherever it's hosted", async () => {
  const row = fake.db.profiles.find((p) => p.id === ALICE);
  row.avatar_url = "https://lh3.googleusercontent.com/a/old-oauth-avatar";
  fake.imageVerdict = { blocked: true, flagged: true, unchecked: false, reasons: ["would refuse if checked"] };
  const res = await edit({ bio: "new bio", avatarUrl: row.avatar_url, coverUrl: "" }, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.equal(row.bio, "new bio");
  assert.equal(row.avatar_url, "https://lh3.googleusercontent.com/a/old-oauth-avatar");
});

test("edit: nothing to change, long bio", async () => {
  assert.equal((await edit({}, { as: "bearer:alice" })).status, 400);
  assert.equal((await edit({ bio: "x".repeat(501) }, { as: "bearer:alice" })).status, 400);
  assert.equal((await edit({ bio: "x".repeat(500) }, { as: "bearer:alice" })).status, 200);
});

test("edit: a banner is your own upload (checked by /api/upload before it was stored)", async () => {
  const cover = `https://cdn.test/ostracon-images/covers/${ALICE}/1.png`;
  let res = await edit({ coverUrl: cover }, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.equal((await json(res)).profile.coverUrl, cover);
  res = await edit({ coverUrl: `https://cdn.test/ostracon-images/covers/${BOB}/1.png` }, { as: "bearer:alice" });
  assert.equal(res.status, 400);
  assert.match((await json(res)).error, /Banner must be an image you uploaded/);
  res = await edit({ coverUrl: null }, { as: "bearer:alice" });
  assert.equal((await json(res)).profile.coverUrl, null);
});

test("suspended: 403 for edits and setup", async () => {
  let res = await edit({ bio: "x" }, { as: "bearer:sam" });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).code, "suspended");
  res = await doSetup(good, { as: "bearer:sam" });
  assert.equal(res.status, 403);
});

test("rate limit: 429, and 503 when Valkey is down", async () => {
  exhaust("ratelimit:write", ALICE, 20);
  assert.equal((await edit({ bio: "x" }, { as: "bearer:alice" })).status, 429);
  exhaust("ratelimit:write", NEW, 20);
  assert.equal((await doSetup(good, { as: "bearer:new" })).status, 429);
  fake.redis.down = true;
  assert.equal((await edit({ bio: "x" }, { as: "bearer:bob" })).status, 503);
});
