// Run with: npm test
// F.10: APP_NSFW (WEB-CHANGES #14). App sessions are recorded for row-level
// security (migration 015), and the API leaves NSFW out of app requests
// when it's "off". Search is covered in search.test.mjs.
import "../register.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, cookieAs, req, json, jwtWith } from "../helpers.mjs";

const device = await import("../../app/api/account/device/route.ts");
const stories = await import("../../app/api/stories/route.ts");
const story = await import("../../app/api/stories/[id]/route.ts");
const search = await import("../../app/api/search/route.ts");

const SESSION = "5e550000-0000-4000-8000-000000000001";
const S_NSFW = "51000000-0000-4000-8000-000000000001";
const S_SFW = "51000000-0000-4000-8000-000000000002";
const S_OWN = "51000000-0000-4000-8000-000000000003";

function appToken(userId, sessionId = SESSION) {
  const token = jwtWith({ sub: userId, aal: "aal1", session_id: sessionId });
  fake.tokens[token] = fake.users[userId];
  return token;
}

beforeEach(() => {
  seed();
  fake.db.communities = [];
  fake.db.tags = [];
  const row = (id, user_id, is_nsfw) => ({ id, user_id, title: id, blurb: null, cover_url: null, status: "ongoing", is_nsfw, content_warning: null, community_id: null, read_count: 0 });
  fake.db.stories = [row(S_NSFW, BOB, true), row(S_SFW, BOB, false), row(S_OWN, ALICE, true)];
  fake.db.fragments = [];
});
afterEach(() => {
  delete process.env.APP_NSFW;
});

test("the app's device report records its session and mirrors APP_NSFW", async () => {
  process.env.APP_NSFW = "off";
  const token = appToken(ALICE);
  const res = await device.POST(req("POST", "/api/account/device", {
    token,
    headers: { "x-ostracon-client": "android" },
    body: { deviceId: "q3Jk8v1sX0b9GmYtPz2wLh" },
  }));
  assert.equal(res.status, 200);
  assert.deepEqual(
    fake.db.app_sessions.map((s) => [s.session_id, s.user_id, s.platform]),
    [[SESSION, ALICE, "android"]],
  );
  assert.equal(fake.db.app_settings.find((s) => s.key === "app_nsfw").value, "off");
});

test("any Bearer request records the session once", async () => {
  const token = appToken(BOB, "5e550000-0000-4000-8000-000000000002");
  await search.GET(req("GET", "/api/search?q=x", { token }));
  await search.GET(req("GET", "/api/search?q=y", { token }));
  assert.equal(fake.db.app_sessions.filter((s) => s.user_id === BOB).length, 1);
  assert.equal(fake.db.app_settings.find((s) => s.key === "app_nsfw").value, "follow_web");
});

test("the web's cookie never makes an app session", async () => {
  cookieAs(ALICE);
  fake.cookieToken = jwtWith({ sub: ALICE, session_id: SESSION });
  await search.GET(req("GET", "/api/search?q=x"));
  assert.equal(fake.db.app_sessions, undefined);
});

test("off: the apps get no NSFW stories but their own; the web is unaffected", async () => {
  process.env.APP_NSFW = "off";
  const list = (opts) => stories.GET(req("GET", `/api/stories?userId=${BOB}`, opts)).then(json);
  assert.deepEqual((await list({ as: "bearer:alice" })).stories.map((s) => s.id), [S_SFW]);
  cookieAs(ALICE);
  assert.deepEqual((await list({})).stories.map((s) => s.id).sort(), [S_NSFW, S_SFW].sort());

  const view = (id, opts) => story.GET(req("GET", `/api/stories/${id}`, opts), { params: Promise.resolve({ id }) });
  assert.equal((await view(S_NSFW, { as: "bearer:alice" })).status, 404);
  assert.equal((await view(S_OWN, { as: "bearer:alice" })).status, 200, "your own NSFW story");
  cookieAs(ALICE);
  assert.equal((await view(S_NSFW, {})).status, 200, "the web");
  const own = await stories.GET(req("GET", "/api/stories", { as: "bearer:alice" })).then(json);
  assert.deepEqual(own.stories.map((s) => s.id), [S_OWN]);
});

test("follow_web (default): the apps see what the account may see, as the web does", async () => {
  const list = await stories.GET(req("GET", `/api/stories?userId=${BOB}`, { as: "bearer:alice" })).then(json);
  assert.deepEqual(list.stories.map((s) => s.id).sort(), [S_NSFW, S_SFW].sort());
});
