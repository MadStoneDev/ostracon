// Run with: npm test
// F.31: a scheduled quote post is checked again when the scheduled job runs.
// If the post it quotes is gone or can't be quoted, it isn't published: it
// goes back to drafts and the writer is told (the push carries no text).
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, fake, seed, req, json } from "../helpers.mjs";
import { QUOTE_RECHECK_AHEAD_MS, quotesToRecheck, scheduledUnpublishedPush } from "../../lib/scheduled-quotes.ts";
import { SCHEDULED_UNPUBLISHED_TEXT } from "@ostracon/shared/notifications";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";

process.env.CRON_SECRET = "cron-test";
const cron = await import("../../app/api/cron/publish-scheduled/route.ts");
const run = () => cron.GET(req("GET", "/api/cron/publish-scheduled", { headers: { authorization: "Bearer cron-test" } }));

const ORIGINAL = "0f310000-0000-4000-8000-000000000001";
const QUOTE = "0f310000-0000-4000-8000-000000000002";
const PLAIN = "0f310000-0000-4000-8000-000000000003";
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const inMs = (ms) => new Date(Date.now() + ms).toISOString();
const row = (id) => fake.db.fragments.find((f) => f.id === id);
const SECRET = "the words nobody else should see on a lock screen";

beforeEach(() => {
  seed();
  fake.db.fragments = [
    { id: ORIGINAL, user_id: BOB, visibility: "public", allow_reposts: true, is_draft: false, deleted_at: null, published_at: ago(864e5) },
    // Alice's quote of it, written two days ago for two minutes from now.
    {
      id: QUOTE,
      user_id: ALICE,
      title: null,
      content: `<p>${SECRET}</p>`,
      quote_of: ORIGINAL,
      is_draft: false,
      deleted_at: null,
      created_at: ago(2 * 864e5),
      published_at: inMs(2 * 60e3),
    },
  ];
  fake.db.fragment_authors = [];
  fake.db.notifications = [];
  fake.db.blocked_users = [];
});

test("the job needs its secret", async () => {
  assert.equal((await cron.GET(req("GET", "/api/cron/publish-scheduled"))).status, 401);
});

test("the original is still there: the quote goes live as scheduled", async () => {
  const body = await json(await run());
  assert.equal(body.unpublished ?? 0, 0);
  assert.equal(row(QUOTE).is_draft, false);
  assert.equal(fake.db.notifications.length, 0);
  assert.equal(fake.pushes.length, 0);
});

test("the original was deleted: back to drafts, the writer told, nothing published", async () => {
  row(ORIGINAL).deleted_at = ago(60e3);
  const body = await json(await run());
  assert.equal(body.unpublished, 1);
  assert.equal(row(QUOTE).is_draft, true);
  assert.equal(row(QUOTE).published_at, null);
  assert.equal(row(QUOTE).quote_of, ORIGINAL, "the draft keeps its quote so the writer can see what it was");
  assert.deepEqual(
    fake.db.notifications.map((n) => [n.user_id, n.type, n.fragment_id]),
    [[ALICE, "scheduled_unpublished", QUOTE]],
  );
  assert.deepEqual(fake.pushes, [{ kind: "scheduled_unpublished", args: [ALICE, QUOTE] }]);

  // A second run (the windows overlap) doesn't notify again.
  await run();
  assert.equal(fake.db.notifications.length, 1);
  assert.equal(fake.pushes.length, 1);
});

test("the original can't be quoted any more (private, quotes off, a block): not published", async () => {
  for (const change of [
    () => (row(ORIGINAL).visibility = "followers"),
    () => (row(ORIGINAL).allow_reposts = false),
    () => fake.db.blocked_users.push({ blocker_id: BOB, blocked_id: ALICE }),
  ]) {
    beforeEachReset();
    change();
    await run();
    assert.equal(row(QUOTE).is_draft, true, change.toString());
    assert.equal(fake.db.notifications.length, 1, change.toString());
  }
});

test("an anonymous scheduled quote: its real writer is told", async () => {
  row(QUOTE).user_id = ANONYMOUS_USER_ID;
  fake.db.fragment_authors = [{ fragment_id: QUOTE, user_id: ALICE }];
  row(ORIGINAL).deleted_at = ago(60e3);
  await run();
  assert.equal(row(QUOTE).is_draft, true);
  assert.equal(fake.db.notifications[0].user_id, ALICE);
});

test("posts due after the next run, and plain posts, aren't touched", async () => {
  row(ORIGINAL).deleted_at = ago(60e3);
  row(QUOTE).published_at = inMs(QUOTE_RECHECK_AHEAD_MS + 60e3);
  fake.db.fragments.push({ id: PLAIN, user_id: ALICE, content: "<p>x</p>", is_draft: false, deleted_at: null, created_at: ago(864e5), published_at: inMs(60e3) });
  await run();
  assert.equal(row(QUOTE).is_draft, false);
  assert.equal(row(PLAIN).is_draft, false);
  assert.equal(fake.db.notifications.length, 0);
});

test("which posts are checked, and the push never has the post's text", () => {
  const now = new Date();
  const posts = [
    { id: "a", quote_of: "o", created_at: ago(864e5), published_at: inMs(60e3) },
    { id: "b", quote_of: null, created_at: ago(864e5), published_at: inMs(60e3) },
    // Posted now (not scheduled): the create check already ran.
    { id: "c", quote_of: "o", created_at: ago(1e3), published_at: ago(1e3) },
    { id: "d", quote_of: "o", created_at: ago(864e5), published_at: inMs(QUOTE_RECHECK_AHEAD_MS + 1e3) },
  ];
  assert.deepEqual(quotesToRecheck(posts, now).map((p) => p.id), ["a"]);

  const push = scheduledUnpublishedPush(ALICE, QUOTE, SCHEDULED_UNPUBLISHED_TEXT);
  assert.equal(push.body, "Your scheduled post wasn't published because the post it quotes is no longer available");
  assert.equal(push.url, `/post/${QUOTE}/edit`);
  assert.equal(push.category, "post_status");
  assert.doesNotMatch(JSON.stringify(push), new RegExp(SECRET));
});

function beforeEachReset() {
  row(ORIGINAL).visibility = "public";
  row(ORIGINAL).allow_reposts = true;
  row(QUOTE).is_draft = false;
  row(QUOTE).published_at = inMs(2 * 60e3);
  fake.db.blocked_users = [];
  fake.db.notifications = [];
  fake.pushes.length = 0;
}
