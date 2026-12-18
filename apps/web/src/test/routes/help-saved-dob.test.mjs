// Run with: npm test. F.27: the app's Help form, Saved list and date of birth.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, BANNED, fake, seed, exhaust, req, json } from "../helpers.mjs";

const support = await import("../../app/api/support/route.ts");
const saved = await import("../../app/api/me/saved/route.ts");
const dob = await import("../../app/api/me/date-of-birth/route.ts");

beforeEach(() => {
  seed();
});

// ---------------------------------------------------------------------------
// POST /api/support
// ---------------------------------------------------------------------------

const message = { name: "Alice", username: "alice", email: "alice@example.com", reason: "technical", message: "The app won't load my drafts." };

test("support: signed out is 401; a signed-in message is emailed, Reply-To the sender", async () => {
  assert.equal((await support.POST(req("POST", "/api/support", { body: message }))).status, 401);
  const res = await support.POST(req("POST", "/api/support", { as: "bearer:alice", body: message }));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { sent: true });
  assert.equal(fake.emails.length, 1);
  const mail = fake.emails[0];
  assert.equal(mail.to, "support@ostracon.app");
  assert.equal(mail.replyTo, "Alice <alice@example.com>");
  assert.match(mail.subject, /Technical Problems/);
  assert.match(mail.text, new RegExp(`Signed in as: ${ALICE}`));
  assert.match(mail.text, /Sent from: the app/);
});

test("support: banned accounts can still write in (to appeal)", async () => {
  const res = await support.POST(req("POST", "/api/support", { as: "bearer:ban", body: { ...message, email: "ban@example.com" } }));
  assert.equal(res.status, 200);
  assert.match(fake.emails[0].text, new RegExp(BANNED));
});

test("support: bad fields come back by field, and nothing is sent", async () => {
  const res = await support.POST(req("POST", "/api/support", { as: "bearer:bob", body: { ...message, email: "nope", reason: "other-thing", message: "" } }));
  assert.equal(res.status, 400);
  const body = await json(res);
  assert.ok(body.fieldErrors.email);
  assert.ok(body.fieldErrors.reason);
  assert.ok(body.fieldErrors.message);
  assert.equal(fake.emails.length, 0);
});

test("support: too many from one email address is 429", async () => {
  exhaust("ratelimit:support", "email:alice@example.com", 3);
  const res = await support.POST(req("POST", "/api/support", { as: "bearer:bob", body: message }));
  assert.equal(res.status, 429);
  assert.match((await json(res)).error, /support@ostracon.app/);
  assert.equal(fake.emails.length, 0);
});

// ---------------------------------------------------------------------------
// GET /api/me/saved
// ---------------------------------------------------------------------------

const P = (n) => `5a7ed000-0000-4000-8000-00000000000${n}`;
const past = (min) => new Date(Date.now() - min * 60_000).toISOString();

/** The fake has no joins: each saved row carries its post as PostgREST would embed it. */
function save(user, n, post, at) {
  fake.db.saved_fragments.push({
    user_id: user,
    fragment_id: P(n),
    created_at: at,
    fragments: {
      id: P(n),
      title: null,
      content: "<p>Hello there</p>",
      is_nsfw: false,
      is_draft: false,
      published_at: past(600),
      deleted_at: null,
      content_warning: null,
      story_id: null,
      profiles: { username: "bob", display_name: "Bob" },
      ...post,
    },
  });
}

test("saved: signed out is 401; your saves, newest first, without drafts or deleted posts", async () => {
  fake.db.saved_fragments = [];
  assert.equal((await saved.GET(req("GET", "/api/me/saved"))).status, 401);
  save(ALICE, 1, { title: "First" }, past(30));
  save(ALICE, 2, { content_warning: "  grief  " }, past(20));
  save(ALICE, 3, { is_draft: true }, past(10));
  save(ALICE, 4, { deleted_at: past(5) }, past(5));
  save(BOB, 5, {}, past(1));
  const res = await saved.GET(req("GET", "/api/me/saved", { as: "bearer:alice" }));
  assert.equal(res.status, 200);
  const body = await json(res);
  const ids = body.items.map((i) => i.postId).sort();
  assert.deepEqual(ids, [P(1), P(2)]);
  const first = body.items.find((i) => i.postId === P(1));
  assert.equal(first.title, "First");
  assert.equal(first.excerpt, "Hello there");
  assert.deepEqual(first.author, { username: "bob", displayName: "Bob" });
  assert.equal(body.items.find((i) => i.postId === P(2)).contentWarning, "grief");
  assert.equal(body.nextCursor, null);
  // The draft, the deleted post and Bob's save aren't counted.
  assert.equal(body.total, 2);
});

test("saved: pages with a cursor", async () => {
  fake.db.saved_fragments = [];
  for (let n = 1; n <= 3; n++) save(ALICE, n, {}, past(n));
  const body = await json(await saved.GET(req("GET", "/api/me/saved?limit=2", { as: "bearer:alice" })));
  assert.equal(body.items.length, 2);
  assert.equal(typeof body.nextCursor, "string");
  assert.equal(body.total, 3);
});

test("saved: the total counts every saved post you can see, not the page's length", async () => {
  fake.db.saved_fragments = [];
  for (let n = 1; n <= 5; n++) save(ALICE, n, {}, past(n));
  save(ALICE, 6, { deleted_at: past(1) }, past(6));
  save(ALICE, 7, { is_draft: true, scheduled_for: new Date(Date.now() + 3_600_000).toISOString(), published_at: null }, past(7));
  save(ALICE, 8, { is_draft: true, published_at: null }, past(8));
  const body = await json(await saved.GET(req("GET", "/api/me/saved?limit=3", { as: "bearer:alice" })));
  assert.equal(body.items.length, 3);
  assert.equal(typeof body.nextCursor, "string");
  // Not "3+": the deleted, scheduled and unpublished posts are left out.
  assert.equal(body.total, 5);
});

// ---------------------------------------------------------------------------
// GET / PUT /api/me/date-of-birth
// ---------------------------------------------------------------------------

test("date of birth: read your own", async () => {
  assert.equal((await dob.GET(req("GET", "/api/me/date-of-birth"))).status, 401);
  const body = await json(await dob.GET(req("GET", "/api/me/date-of-birth", { as: "bearer:alice" })));
  assert.equal(body.dateOfBirth, "1990-01-01");
});

test("date of birth: set once when missing; the same date again is fine", async () => {
  fake.db.profile_private = fake.db.profile_private.filter((r) => r.user_id !== BOB);
  let res = await dob.PUT(req("PUT", "/api/me/date-of-birth", { as: "bearer:bob", body: { dateOfBirth: "1985-06-15" } }));
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { dateOfBirth: "1985-06-15" });
  assert.equal(fake.db.profile_private.find((r) => r.user_id === BOB).date_of_birth, "1985-06-15");
  res = await dob.PUT(req("PUT", "/api/me/date-of-birth", { as: "bearer:bob", body: { dateOfBirth: "1985-06-15" } }));
  assert.equal(res.status, 200);
});

test("date of birth: can't be changed once set", async () => {
  const res = await dob.PUT(req("PUT", "/api/me/date-of-birth", { as: "bearer:alice", body: { dateOfBirth: "1991-01-01" } }));
  assert.equal(res.status, 409);
  assert.equal(fake.db.profile_private.find((r) => r.user_id === ALICE).date_of_birth, "1990-01-01");
});

test("date of birth: under 21, in the future or not a date is refused", async () => {
  fake.db.profile_private = fake.db.profile_private.filter((r) => r.user_id !== BOB);
  const young = `${new Date().getUTCFullYear() - 18}-01-01`;
  for (const value of [young, "2999-01-01", "1990-02-30", "not a date", 19900101]) {
    const res = await dob.PUT(req("PUT", "/api/me/date-of-birth", { as: "bearer:bob", body: { dateOfBirth: value } }));
    assert.equal(res.status, 400, String(value));
  }
  assert.equal(fake.db.profile_private.some((r) => r.user_id === BOB), false);
  // Not yet set up (no profile) is allowed through the gate.
  const res = await dob.GET(req("GET", "/api/me/date-of-birth", { as: "bearer:new" }));
  assert.equal(res.status, 200);
  assert.equal((await json(res)).dateOfBirth, null);
});
