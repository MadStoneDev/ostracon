// Run with: npm test
// F.10: the App Review sign-in on POST /api/auth/otp (WEB-CHANGES #16).
import "../register.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, fake, seed, exhaust, req, json } from "../helpers.mjs";

const route = await import("../../app/api/auth/otp/route.ts");
const post = (body, ip = "203.0.113.9") =>
  route.POST(req("POST", "/api/auth/otp", { body, headers: { "cf-connecting-ip": ip } }));

const REVIEW = "alice@example.com";
const CODE = "246810";

beforeEach(() => {
  seed();
  fake.db.moderation_audit_log = [];
  process.env.REVIEW_ACCOUNT_EMAIL = REVIEW;
  process.env.REVIEW_ACCOUNT_CODE = CODE;
});
afterEach(() => {
  delete process.env.REVIEW_ACCOUNT_EMAIL;
  delete process.env.REVIEW_ACCOUNT_CODE;
});

test("the review email signs in with the review code, and every use is in the audit log", async () => {
  let res = await post({ email: REVIEW, client: "app" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { sent: true });
  assert.equal(fake.emails.length, 0, "no email is sent to the review account");

  for (let i = 0; i < 2; i++) {
    res = await post({ email: REVIEW, client: "app", code: CODE });
    assert.equal(res.status, 200);
    const body = await json(res);
    assert.equal(body.user.id, ALICE);
    assert.ok(body.session.access_token);
  }
  assert.equal(fake.db.moderation_audit_log.length, 2);
  const [entry] = fake.db.moderation_audit_log;
  assert.equal(entry.action, "auth.review_sign_in");
  assert.equal(entry.actor_id, ALICE);
  assert.equal(entry.target_id, ALICE);
  assert.deepEqual(entry.metadata, { client: "app", ip: "203.0.113.9" });
});

test("only that email: another address can't use the review code", async () => {
  const res = await post({ email: "bob@example.com", client: "app", code: CODE });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).code, "invalid_code");
  assert.equal(fake.db.moderation_audit_log.length, 0);
});

test("a wrong code for the review email is refused (and not logged as a use)", async () => {
  const res = await post({ email: REVIEW, client: "app", code: "111111" });
  assert.equal(res.status, 400);
  assert.equal(fake.db.moderation_audit_log.length, 0);
});

test("fully off when either setting is unset: the code doesn't work and emails are sent as usual", async () => {
  for (const unset of ["REVIEW_ACCOUNT_EMAIL", "REVIEW_ACCOUNT_CODE"]) {
    seed();
    fake.db.moderation_audit_log = [];
    process.env.REVIEW_ACCOUNT_EMAIL = REVIEW;
    process.env.REVIEW_ACCOUNT_CODE = CODE;
    delete process.env[unset];
    const res = await post({ email: REVIEW, client: "app", code: CODE });
    assert.equal(res.status, 400, unset);
    assert.equal(fake.db.moderation_audit_log.length, 0);
    await post({ email: REVIEW, client: "app" });
    assert.equal(fake.emails.length, 1, `${unset}: a normal code is emailed`);
  }
});

test("rate limited: 10 an hour for the review email, from anywhere", async () => {
  exhaust("ratelimit:review-sign-in", "all", 10);
  const res = await post({ email: REVIEW, client: "app", code: CODE }, "198.51.100.7");
  assert.equal(res.status, 429);
  assert.equal(fake.db.moderation_audit_log.length, 0);
  // Other people's sign-in isn't affected.
  assert.equal((await post({ email: "bob@example.com", client: "app" })).status, 200);
});

test("the usual per-email limit applies too", async () => {
  exhaust("ratelimit:auth", REVIEW, 5);
  assert.equal((await post({ email: REVIEW, client: "app", code: CODE })).status, 429);
});
