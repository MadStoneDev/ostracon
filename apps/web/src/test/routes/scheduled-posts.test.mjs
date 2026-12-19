// Run with: npm test
// F.31, F.36: a scheduled post waits as "scheduled", seen by nobody but its
// writer, until the job releases it. The release checks the community, the
// quoted post and Sensitive again, in the same step that puts it up. A "no"
// sends it back to drafts and tells the writer; an error leaves it
// scheduled for the next run, and staff hear about it after three.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, params, json, settled } from "../helpers.mjs";
import { scheduledUnpublishedPush } from "../../lib/scheduled-posts.ts";
import { SCHEDULED_UNPUBLISHED_TEXT } from "@ostracon/shared/notifications";

process.env.CRON_SECRET = "cron-test";
const cron = await import("../../app/api/cron/publish-scheduled/route.ts");
const posts = await import("../../app/api/posts/route.ts");
const postById = await import("../../app/api/posts/[id]/route.ts");
const run = async () => json(await cron.GET(req("GET", "/api/cron/publish-scheduled", { headers: { authorization: "Bearer cron-test" } })));

const ORIGINAL = "0f310000-0000-4000-8000-000000000001";
const POST = "0f310000-0000-4000-8000-000000000002";
const K = "c3600000-0000-4000-8000-000000000001";
const STORY = "5f360000-0000-4000-8000-000000000001";
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const inMs = (ms) => new Date(Date.now() + ms).toISOString();
const row = (id = POST) => fake.db.fragments.find((f) => f.id === id);
const pushes = (kind) => fake.pushes.filter((p) => p.kind === kind);
const SECRET = "the words nobody else should see on a lock screen";
const CRISIS = "<p>honestly I might just kms tonight</p>";
const create = (body) => posts.POST(req("POST", "/api/posts", { as: "bearer:alice", body }));
const patch = (body, id = POST) => postById.PATCH(req("PATCH", `/api/posts/${id}`, { as: "bearer:alice", body }), params({ id }));

const SCHEDULED = {
  id: POST, user_id: ALICE, title: null, content: `<p>${SECRET}</p>`, quote_of: null, community_id: null, story_id: null,
  is_draft: true, scheduled_for: null, published_at: null, deleted_at: null, is_sensitive: false, sensitive_confirmed: false,
  is_anonymous: false, release_failures: 0, created_at: ago(2 * 864e5), visibility: "public", allow_reposts: true, revision: 2,
};

function reset(over = {}) {
  fake.db.fragments = [
    { id: ORIGINAL, user_id: BOB, visibility: "public", allow_reposts: true, is_sensitive: false, is_draft: false, deleted_at: null, published_at: ago(864e5) },
    { ...SCHEDULED, scheduled_for: ago(60e3), ...over },
  ];
  for (const t of ["fragment_authors", "notifications", "blocked_users", "community_bans", "posts_moderation", "fragments_tags"]) fake.db[t] = [];
  fake.db.communities = [{ id: K, name: "k", post_permission: "members" }];
  fake.db.community_members = [{ community_id: K, user_id: ALICE, role: "member" }];
  fake.db.subscriptions = [{ id: "s", profile_id: ALICE, status: "active", current_period_end: inMs(20 * 864e5) }];
  fake.db.stories = [{ id: STORY, user_id: ALICE, title: "S", is_nsfw: false, content_warning: null, community_id: null }];
  fake.pushes.length = 0;
  fake.failRpc = null;
}
beforeEach(() => {
  seed();
  reset();
});

test("the job needs its secret", async () => {
  assert.equal((await cron.GET(req("GET", "/api/cron/publish-scheduled"))).status, 401);
});

// ---------------------------------------------------------------- the state

test("scheduling stores it as scheduled: not published, and nobody is told", async () => {
  const at = inMs(3 * 864e5);
  const res = await create({ content: "<p>later, @bob</p>", scheduledFor: at });
  assert.equal(res.status, 201);
  const p = row((await json(res)).id);
  assert.deepEqual([p.is_draft, p.scheduled_for, p.published_at], [true, at, null]);
  await settled();
  assert.equal(fake.rpcCalls.filter((c) => c.name === "notify_mentions").length, 0);
});

test("posted now: live at once, dated by the database, never scheduled", async () => {
  for (const scheduledFor of [undefined, null, inMs(20e3), ago(60e3)]) {
    const p = row((await json(await create({ content: "<p>now</p>", scheduledFor }))).id);
    assert.equal(p.is_draft, false);
    assert.equal(p.scheduled_for, null);
    assert.ok(Date.parse(p.published_at) <= Date.now());
  }
  const before = fake.db.fragments.map((f) => ({ ...f })).filter((f) => f.id !== POST);
  await run();
  for (const b of before) assert.deepEqual(row(b.id), b, "the job doesn't touch a post that's up");
});

test("a chapter can be scheduled too: its followers hear when it's released", async () => {
  const chapters = await import("../../app/api/stories/[id]/chapters/route.ts");
  const res = await chapters.POST(
    req("POST", `/api/stories/${STORY}/chapters`, { as: "bearer:alice", body: { content: "<p>one</p>", scheduledFor: inMs(36e5) } }),
    params({ id: STORY }),
  );
  const { id } = await json(res);
  await settled();
  assert.equal(pushes("chapter").length, 0);
  row(id).scheduled_for = ago(1e3);
  await run();
  assert.deepEqual(pushes("chapter").map((p) => p.args), [[id]]);
});

test("editing one: keeps its time, moves it, goes back to a draft, or goes up now", async () => {
  const at = inMs(36e5);
  const check = async (body, expected) => {
    reset({ scheduled_for: at, release_failures: 2 });
    const res = await patch(body);
    assert.equal(res.status, 200, JSON.stringify(body));
    const p = row();
    assert.equal(p.scheduled_for ? "scheduled" : p.is_draft ? "draft" : "live", expected, JSON.stringify(body));
    assert.equal(!!p.published_at, expected === "live");
    assert.equal(p.release_failures, 0);
    return p;
  };
  assert.equal((await check({ title: "Typo" }, "scheduled")).scheduled_for, at);
  // Older apps say isDraft: false and nothing about the time.
  assert.equal((await check({ title: "Typo", isDraft: false }, "scheduled")).scheduled_for, at);
  assert.equal((await check({ title: "Typo", isDraft: false, scheduledFor: at }, "scheduled")).scheduled_for, at);
  const later = inMs(72e5);
  assert.equal((await check({ isDraft: false, scheduledFor: later }, "scheduled")).scheduled_for, later);
  await check({ isDraft: true }, "draft");
  await check({ scheduledFor: null }, "draft");
  await check({ isDraft: false, scheduledFor: null }, "live");
  await check({ isDraft: false, scheduledFor: ago(60e3) }, "live");
});

test("a due one the job hasn't reached can still be edited, and stays scheduled", async () => {
  const at = row().scheduled_for;
  assert.equal((await patch({ title: "Typo", isDraft: false, scheduledFor: at })).status, 200);
  assert.equal(row().scheduled_for, at);
});

test("a draft becomes scheduled; a post that's up can't", async () => {
  reset({ scheduled_for: null });
  const at = inMs(36e5);
  assert.equal((await patch({ isDraft: false, scheduledFor: at })).status, 200);
  assert.equal(row().scheduled_for, at);

  reset({ scheduled_for: null, is_draft: false, published_at: ago(36e5) });
  const was = row().published_at;
  const res = await patch({ scheduledFor: at });
  assert.equal(res.status, 400);
  assert.equal((await patch({ title: "Typo", scheduledFor: was })).status, 200, "its own time is fine");
  assert.deepEqual([row().is_draft, row().scheduled_for, row().published_at], [false, null, was]);
});

// -------------------------------------------------------------- the release

test("through the due time: nothing before it, then up and dated when it was released", async () => {
  reset({ scheduled_for: inMs(400) });
  assert.equal((await run()).published, 0);
  assert.equal(row().is_draft, true);
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(row().is_draft, true, "its time passing changes nothing by itself");
  const released = Date.now();
  assert.equal((await run()).published, 1);
  assert.equal(row().is_draft, false);
  assert.equal(row().scheduled_for, null);
  assert.ok(Date.parse(row().published_at) >= released - 5, "the release time, not the due time");
  // Again: nothing more happens.
  const after = { ...row() };
  assert.equal((await run()).published, 0);
  assert.deepEqual(row(), after);
});

test("edited while the job runs: not released at the version it read", async () => {
  const real = fake.rpc.release_scheduled_post;
  assert.equal(real, undefined);
  await run();
  const call = fake.rpcCalls.find((c) => c.name === "release_scheduled_post");
  assert.deepEqual(call.args, { p_id: POST, p_revision: 2, p_crisis: false });
});

test("the original is still there: the quote goes up, its author and mentions are told once", async () => {
  reset({ quote_of: ORIGINAL });
  await run();
  await run();
  assert.equal(row().is_draft, false);
  assert.deepEqual(fake.db.notifications.map((n) => [n.user_id, n.type]), [[BOB, "quote"]]);
  assert.equal(row().announce_pending, false);
});

test("the original is gone or can't be quoted: back to drafts, the writer told once", async () => {
  for (const change of [
    () => (row(ORIGINAL).deleted_at = ago(60e3)),
    () => (row(ORIGINAL).visibility = "followers"),
    () => (row(ORIGINAL).allow_reposts = false),
    () => (row(ORIGINAL).is_sensitive = true),
    () => fake.db.blocked_users.push({ blocker_id: BOB, blocked_id: ALICE }),
  ]) {
    reset({ quote_of: ORIGINAL });
    change();
    assert.equal((await run()).unpublished, 1, change.toString());
    await run();
    assert.deepEqual([row().is_draft, row().scheduled_for, row().published_at], [true, null, null]);
    assert.equal(row().quote_of, ORIGINAL, "the draft keeps its quote so the writer can see what it was");
    assert.deepEqual(fake.db.notifications.map((n) => [n.user_id, n.type, n.fragment_id]), [[ALICE, "scheduled_unpublished", POST]]);
    assert.deepEqual(fake.pushes, [{ kind: "scheduled_unpublished", args: [ALICE, POST, "quote"] }]);
  }
});

test("an anonymous one: its real writer is told", async () => {
  reset({ quote_of: ORIGINAL, is_anonymous: true });
  row(ORIGINAL).deleted_at = ago(60e3);
  await run();
  assert.equal(fake.db.notifications[0].user_id, ALICE);
  assert.equal(pushes("scheduled_unpublished")[0].args[0], ALICE);
});

test("the community says no: back to drafts", async () => {
  for (const change of [
    () => fake.db.community_bans.push({ community_id: K, user_id: ALICE, expires_at: null }),
    () => (fake.db.community_members = []),
    () => (fake.db.communities[0].post_permission = "mods"),
  ]) {
    reset({ community_id: K });
    change();
    assert.equal((await run()).unpublished, 1, change.toString());
    assert.deepEqual(pushes("scheduled_unpublished").map((p) => p.args), [[ALICE, POST, "community"]]);
  }
  reset({ community_id: K });
  assert.equal((await run()).published, 1);
});

test("crisis wording: asked when scheduled, the answer kept, and checked again at release", async () => {
  const at = inMs(36e5);
  const asked = await create({ content: CRISIS, scheduledFor: at });
  assert.equal(asked.status, 409);
  const { id } = await json(await create({ content: CRISIS, scheduledFor: at, sensitiveConfirmed: true }));
  assert.equal(row(id).sensitive_confirmed, true);
  await settled();
  assert.equal(fake.db.posts_moderation.length, 0, "staff can't see it yet");
  // A settings change keeps the answer; new words are asked about again.
  assert.equal((await patch({ commentsOpen: false }, id)).status, 200);
  assert.equal(row(id).sensitive_confirmed, true);
  assert.equal((await patch({ content: `${CRISIS}<p>more</p>` }, id)).status, 409);

  row(id).scheduled_for = ago(1e3);
  await run();
  await settled();
  assert.equal(row(id).is_draft, false);
  assert.equal(fake.db.posts_moderation.filter((m) => m.post_id === id && m.reason === "self_harm").length, 1, "flagged once it's up");

  // Never asked (a word added to the list since): back to drafts.
  reset({ content: CRISIS });
  assert.equal((await run()).unpublished, 1);
  assert.equal(fake.db.notifications[0].type, "scheduled_unpublished_sensitive");
  assert.deepEqual(pushes("scheduled_unpublished")[0].args, [ALICE, POST, "sensitive"]);
  reset({ content: CRISIS, is_sensitive: true });
  assert.equal((await run()).published, 1);
});

test("G.1: a suspended or banned writer's posts are held, then go up once it's over", async () => {
  const alice = fake.db.profiles.find((p) => p.id === ALICE);
  for (const [status, until] of [["suspended", inMs(864e5)], ["suspended", null], ["banned", null]]) {
    reset();
    const before = { ...row() };
    Object.assign(alice, { account_status: status, suspended_until: until });
    const body = await run();
    assert.deepEqual([body.published, body.unpublished, body.failed], [0, 0, 0], status);
    assert.deepEqual(row(), before, "nothing about it changes");
    assert.deepEqual([fake.db.notifications, fake.pushes], [[], []]);
  }
  Object.assign(alice, { account_status: "suspended", suspended_until: ago(1e3) });
  assert.equal((await run()).published, 1, "a suspension that has run out");
});

test("G.1: deleting a community sends what's scheduled in it to drafts and tells the writers", async () => {
  const community = await import("../../app/api/communities/[name]/route.ts");
  reset({ community_id: K, scheduled_for: inMs(36e5) });
  fake.db.community_members = [{ community_id: K, user_id: BOB, role: "admin" }, { community_id: K, user_id: ALICE, role: "member" }];
  const del = (as) => community.DELETE(req("DELETE", "/api/communities/k", { as }), params({ name: "k" }));
  assert.notEqual((await del("bearer:alice")).status, 200, "admins only");
  assert.ok(row().scheduled_for);
  assert.equal((await del("bearer:bob")).status, 200);
  await settled();
  assert.deepEqual([row().is_draft, row().scheduled_for, row().community_id], [true, null, null]);
  assert.deepEqual(fake.db.notifications.map((n) => [n.user_id, n.type, n.fragment_id]), [[ALICE, "scheduled_community_deleted", POST]]);
  assert.deepEqual(fake.pushes, [{ kind: "scheduled_unpublished", args: [ALICE, POST, "community_deleted"] }]);
  assert.equal((await run()).published, 0);
});

test("G.1: the Scheduled list is the writer's own, and works after Ostracon+ ends", async () => {
  const list = await import("../../app/api/me/scheduled/route.ts");
  const get = async (as) => json(await list.GET(req("GET", "/api/me/scheduled", { as })));
  reset({ scheduled_for: inMs(36e5), community_id: K });
  fake.db.subscriptions = [];
  const mine = await get("bearer:alice");
  assert.equal(mine.total, 1);
  assert.deepEqual([mine.scheduled[0].id, mine.scheduled[0].scheduledFor, mine.scheduled[0].communityName, mine.scheduled[0].revision], [POST, row().scheduled_for, "k", 2]);
  assert.deepEqual((await get("bearer:bob")).scheduled, []);
  assert.equal((await list.GET(req("GET", "/api/me/scheduled"))).status, 401);
  // Lapsed: a new time is refused, cancelling isn't, and what's queued still goes up.
  assert.equal((await patch({ isDraft: false, scheduledFor: inMs(72e5), revision: 2 })).status, 403);
  row().scheduled_for = ago(1e3);
  assert.equal((await run()).published, 1);
  reset({ scheduled_for: inMs(36e5) });
  fake.db.subscriptions = [];
  assert.equal((await patch({ isDraft: true, scheduledFor: null, revision: 2 })).status, 200);
  assert.deepEqual([row().is_draft, row().scheduled_for], [true, null]);
});

// --------------------------------------------------------------- the errors

test("an error never takes a post back: it stays scheduled and goes up on the next run", async () => {
  reset({ quote_of: ORIGINAL });
  const at = row().scheduled_for;
  fake.failRpc = "release_scheduled_post";
  const body = await run();
  assert.deepEqual([body.published, body.unpublished, body.failed], [0, 0, 1]);
  assert.equal(row().scheduled_for, at);
  assert.equal(fake.db.notifications.length, 0);
  assert.equal(fake.pushes.length, 0);
  fake.failRpc = null;
  assert.equal((await run()).published, 1);
});

test("staff are pushed after three failed runs, not before, and without the post's text", async () => {
  fake.failRpc = "release_scheduled_post";
  await run();
  await run();
  assert.equal(pushes("staff_priority").length, 0);
  await run();
  assert.equal(pushes("staff_priority").length, 1);
  const [report] = pushes("staff_priority")[0].args;
  assert.ok(report.dedupeKey.includes(POST));
  assert.doesNotMatch(JSON.stringify(report), new RegExp(SECRET));
});

test("publishing a draft now: a quoted post that can't be read is an error, not gone", async () => {
  reset({ quote_of: ORIGINAL, scheduled_for: null });
  fake.failSelect = "blocked_users";
  const res = await patch({ isDraft: false });
  assert.equal(res.status, 500);
  assert.notEqual((await json(res)).code, "quote_unavailable");
  assert.equal(row().is_draft, true);
  fake.failSelect = null;
  row(ORIGINAL).deleted_at = ago(1e3);
  assert.equal((await json(await patch({ isDraft: false }))).code, "quote_unavailable");
});

test("the push never has the post's text", () => {
  const push = scheduledUnpublishedPush(ALICE, POST, SCHEDULED_UNPUBLISHED_TEXT);
  assert.equal(push.body, "Your scheduled post wasn't published because the post it quotes is no longer available");
  assert.equal(push.url, `/post/${POST}/edit`);
  assert.equal(push.category, "post_status");
  assert.doesNotMatch(JSON.stringify(push), new RegExp(SECRET));
});
