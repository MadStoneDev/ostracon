// Run with: npm test
// F.36: migration 034 takes every table write away from signed-in clients.
// The routes and actions that took their place check the account and the
// rate limit, and only ever write the caller's own rows.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, cookieAs, exhaust, fake, json, params, req, seed } from "../helpers.mjs";

const actions = {
  ...(await import("../../actions/follow-actions.ts")),
  ...(await import("../../actions/block-actions.ts")),
  ...(await import("../../actions/mute-actions.ts")),
  ...(await import("../../actions/save-actions.ts")),
  ...(await import("../../actions/conversation-mute-actions.ts")),
  ...(await import("../../actions/conversation-actions.ts")),
  ...(await import("../../actions/notification-actions.ts")),
  ...(await import("../../actions/profile-actions.ts")),
  ...(await import("../../actions/content-settings-actions.ts")),
  ...(await import("../../actions/date-of-birth-actions.ts")),
};
const series = await import("../../actions/series-actions.ts");
const stories = await import("../../actions/story-actions.ts");
const { removeOwnComment } = await import("../../lib/server/comments.ts");
const { cookieWriteContext } = await import("../../lib/server/write-auth.ts");
const settings = await import("../../app/api/me/settings/route.ts");
const convRead = await import("../../app/api/conversations/[id]/read/route.ts");
const notesRead = await import("../../app/api/notifications/read/route.ts");
const push = await import("../../app/api/push/subscribe/route.ts");
const feedTab = await import("../../app/api/feed/tab/route.ts");
const join = await import("../../app/api/communities/[name]/join/route.ts");
const member = await import("../../app/api/communities/[name]/members/[userId]/route.ts");

const POST = "90000000-0000-4000-8000-000000000001";
const CONV = "c0000000-0000-4000-8000-000000000001";
const NOTE = "d0000000-0000-4000-8000-000000000001";
const NOTE2 = "d0000000-0000-4000-8000-000000000002";
const COMM = "e0000000-0000-4000-8000-000000000001";
const COMMENT = "f0000000-0000-4000-8000-000000000001";
const privateOf = (id) => fake.db.profile_private.find((p) => p.user_id === id);

beforeEach(() => {
  seed();
  fake.db.fragments = [{ id: POST, user_id: BOB, is_draft: false, visibility: "public", deleted_at: null }];
  fake.db.fragment_comments = [{ id: COMMENT, fragment_id: POST, user_id: SAM }];
  fake.db.conversation_participants = [
    { conversation_id: CONV, user_id: ALICE, status: "accepted", last_read_at: null },
    { conversation_id: CONV, user_id: BOB, status: "accepted", last_read_at: null },
  ];
  fake.db.notifications = [
    { id: NOTE, user_id: ALICE, read: false },
    { id: NOTE2, user_id: BOB, read: false },
  ];
});

/** Every action that used to write as the user. */
const WRITES = {
  follow: () => actions.followUser(BOB),
  unfollow: () => actions.unfollowUser(BOB),
  block: () => actions.blockUser(BOB),
  unblock: () => actions.unblockUser(BOB),
  mute: () => actions.muteUser(BOB),
  unmute: () => actions.unmuteUser(BOB),
  save: () => actions.saveFragment(POST),
  unsave: () => actions.unsaveFragment(POST),
  muteConversation: () => actions.muteConversation(CONV),
  unmuteConversation: () => actions.unmuteConversation(CONV),
  accept: () => actions.acceptMessageRequest(CONV),
  decline: () => actions.declineMessageRequest(CONV),
  start: () => actions.createConversation([BOB]),
  markRead: () => actions.markNotificationsRead([NOTE]),
  deleteNotification: () => actions.deleteNotification(NOTE),
  profile: () => actions.updateProfile({ bio: "hi" }),
  nsfw: () => actions.setNsfwOptIn(true),
  dob: () => actions.saveDateOfBirthAction("1990-01-01"),
  threadFollow: () => series.setStoryFollow(BOB, "a-thread", true),
  storyFollow: () => stories.followStory(POST, false),
  deleteComment: async () => removeOwnComment(await cookieWriteContext(), COMMENT),
};

test("a suspended account is refused by every action, and nothing changes", async () => {
  cookieAs(SAM);
  for (const [name, run] of Object.entries(WRITES)) {
    const before = JSON.stringify(fake.db);
    const result = await run();
    assert.equal(result.success, false, name);
    assert.match(result.error, /suspended/, name);
    assert.equal(JSON.stringify(fake.db), before, name);
  }
});

test("every action counts towards a rate limit, undoing included", async () => {
  cookieAs(ALICE);
  for (const p of ["write", "message", "reading"]) {
    exhaust(`ratelimit:${p}`, ALICE, 60);
    exhaust(`ratelimit:${p}`, `read:${ALICE}`, 60);
  }
  for (const [name, run] of Object.entries(WRITES)) {
    const result = await run();
    assert.equal(result.success, false, name);
    assert.match(result.error, /Too many requests/, name);
  }
});

test("save: only a post you can see; a failed lookup saves nothing", async () => {
  cookieAs(ALICE);
  assert.deepEqual(await actions.saveFragment("90000000-0000-4000-8000-0000000000ff"), { success: false, error: "Post not found" });
  fake.failSelect = "fragments";
  assert.equal((await actions.saveFragment(POST)).success, false);
  fake.failSelect = null;
  assert.equal(fake.db.saved_fragments?.length ?? 0, 0);
  assert.equal((await actions.saveFragment(POST)).success, true);
  assert.deepEqual(fake.db.saved_fragments.map((r) => r.user_id), [ALICE]);
});

test("blocking ends the follows both ways", async () => {
  fake.db.follows = [{ follower_id: ALICE, following_id: BOB }, { follower_id: BOB, following_id: ALICE }, { follower_id: SAM, following_id: BOB }];
  cookieAs(ALICE);
  assert.equal((await actions.blockUser(BOB)).success, true);
  assert.deepEqual(fake.db.follows, [{ follower_id: SAM, following_id: BOB }]);
});

test("settings: your own, the whole object, as JSON", async () => {
  const put = (body, as = "bearer:alice") => settings.PUT(req("PUT", "/api/me/settings", { as, body }));
  assert.equal((await put({ settings: {} }, null)).status, 401);
  assert.equal((await put({ settings: {} }, "bearer:sam")).status, 403);
  privateOf(ALICE).settings = { font: "serif", beta: true };
  const res = await put({ settings: { font: "sans" } });
  assert.equal(res.status, 200);
  assert.deepEqual(privateOf(ALICE).settings, { font: "sans" });
  assert.deepEqual(privateOf(BOB).settings, {});
  assert.equal(privateOf(ALICE).date_of_birth, "1990-01-01", "nothing else on the row changes");
  for (const bad of [undefined, null, [], "x", 3]) assert.equal((await put({ settings: bad })).status, 400);
  assert.equal((await put({ settings: { x: "y".repeat(40_000) } })).status, 413);
  exhaust("ratelimit:write", `settings:${ALICE}`, 20);
  assert.equal((await put({ settings: {} })).status, 429);
});

test("settings: keys only Ostracon sets can stay or go, not be added or changed", async () => {
  const put = (s) => settings.PUT(req("PUT", "/api/me/settings", { as: "bearer:alice", body: { settings: s } }));
  privateOf(ALICE).settings = { supporter: true };
  assert.equal((await put({ supporter: true, font: "sans" })).status, 200);
  assert.equal((await put({ supporter: "gold" })).status, 403);
  assert.equal((await put({ nsfw_level: 2 })).status, 403);
  assert.deepEqual(privateOf(ALICE).settings, { supporter: true, font: "sans" });
  assert.equal((await put({ font: "sans" })).status, 200);
});

test("marking a conversation read: your row only, 404 when you're not in it", async () => {
  const read = (id, as = "bearer:alice") => convRead.POST(req("POST", `/api/conversations/${id}/read`, { as }), params({ id }));
  assert.equal((await read(CONV, null)).status, 401);
  assert.equal((await read(CONV, "bearer:sam")).status, 403);
  assert.equal((await read("nope")).status, 404);
  assert.equal((await read(NOTE)).status, 404);
  const res = await read(CONV);
  assert.equal(res.status, 200);
  const [mine, theirs] = fake.db.conversation_participants;
  assert.equal(mine.last_read_at, (await json(res)).lastReadAt);
  assert.equal(theirs.last_read_at, null);
  exhaust("ratelimit:reading", `read:${ALICE}`, 60);
  assert.equal((await read(CONV)).status, 429);
});

test("marking notifications read: some or all, only your own", async () => {
  const read = (body, as = "bearer:alice") => notesRead.POST(req("POST", "/api/notifications/read", { as, body }));
  assert.equal((await read({ all: true }, null)).status, 401);
  assert.equal((await read({})).status, 400);
  assert.equal((await read({ ids: ["x"] })).status, 400);
  assert.equal((await read({ ids: [NOTE, NOTE2] })).status, 200);
  assert.deepEqual(fake.db.notifications.map((n) => n.read), [true, false]);
  assert.equal((await read({ all: true }, "bearer:bob")).status, 200);
  assert.deepEqual(fake.db.notifications.map((n) => n.read), [true, true]);
});

test("sign out everywhere removes all your push tokens and nobody else's", async () => {
  fake.db.push_tokens = [{ user_id: ALICE, token: "a" }, { user_id: ALICE, token: "b" }, { user_id: BOB, token: "a" }];
  const del = (body) => push.DELETE(req("DELETE", "/api/push/subscribe", { as: "bearer:alice", body }));
  assert.equal((await del({})).status, 400);
  assert.equal(fake.db.push_tokens.length, 3);
  assert.equal((await del({ all: true })).status, 200);
  assert.deepEqual(fake.db.push_tokens, [{ user_id: BOB, token: "a" }]);
});

test("the feed tab: not for a suspended account", async () => {
  const put = (as) => feedTab.PUT(req("PUT", "/api/feed/tab", { as, body: { tab: "hot" } }));
  assert.equal((await put("bearer:sam")).status, 403);
  assert.equal((await put("bearer:alice")).status, 200);
  assert.equal(privateOf(ALICE).feed_tab, "hot");
});

test("date of birth: two at once can't both set it", async () => {
  privateOf(ALICE).date_of_birth = null;
  cookieAs(ALICE);
  fake.beforeUpdate = (table) => {
    if (table !== "profile_private") return;
    fake.beforeUpdate = null;
    privateOf(ALICE).date_of_birth = "1980-02-02";
  };
  const result = await actions.saveDateOfBirthAction("1990-03-05");
  assert.equal(result.success, false);
  assert.equal(privateOf(ALICE).date_of_birth, "1980-02-02");
});

test("communities: a ban holds, a failed ban check lets nobody in, and a paid one takes nobody straight in", async () => {
  const go = () => join.POST(req("POST", "/api/communities/quiet/join", { as: "bearer:alice" }), params({ name: "quiet" }));
  fake.db.communities = [{ id: COMM, name: "quiet", join_type: "open", created_by: BOB }];
  fake.db.community_bans = [{ community_id: COMM, user_id: ALICE, expires_at: null }];
  assert.equal((await go()).status, 403);
  fake.db.community_bans = [];
  fake.failSelect = "community_bans";
  assert.equal((await go()).status, 500);
  fake.failSelect = null;
  fake.db.communities[0].join_type = "paid";
  assert.equal((await go()).status, 403);
  assert.equal(fake.db.community_members?.length ?? 0, 0);
});

test("communities: changing and removing members is rate limited", async () => {
  fake.db.communities = [{ id: COMM, name: "quiet", join_type: "open", created_by: ALICE }];
  fake.db.community_members = [{ community_id: COMM, user_id: ALICE, role: "admin" }, { community_id: COMM, user_id: BOB, role: "member" }];
  const p = params({ name: "quiet", userId: BOB });
  exhaust("ratelimit:community", `members:${ALICE}`, 10);
  const body = { role: "moderator" };
  assert.equal((await member.PATCH(req("PATCH", "/x", { as: "bearer:alice", body }), p)).status, 429);
  assert.equal((await member.DELETE(req("DELETE", "/x", { as: "bearer:alice" }), p)).status, 429);
  assert.equal(fake.db.community_members[1].role, "member");
});
