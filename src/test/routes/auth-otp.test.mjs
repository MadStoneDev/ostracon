// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, NEW, fake, seed, exhaust, req, json } from "../helpers.mjs";

const route = await import("../../app/api/auth/otp/route.ts");
const post = (body, headers = {}) =>
  route.POST(req("POST", "/api/auth/otp", { body, headers: { "cf-connecting-ip": "203.0.113.9", ...headers } }));

beforeEach(() => seed());

test("app: sends a code by email, with the 6-digit code shown for the app", async () => {
  const res = await post({ email: " Alice@Example.com ", client: "app" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { sent: true });
  assert.equal(fake.emails.length, 1);
  const [mail] = fake.emails;
  assert.equal(mail.to, "alice@example.com");
  assert.equal(mail.subject, "123456 is your Ostracon sign-in code");
  assert.ok(mail.html.includes("Enter this code in the Ostracon app"));
  assert.ok(mail.html.includes("https://ostracon.test/auth/confirm?token_hash=magic-token&amp;type=magiclink"));
});

test("app: a new email address gets an account", async () => {
  const res = await post({ email: "fresh@example.com", client: "app" });
  assert.equal(res.status, 200);
  assert.ok(Object.values(fake.users).some((u) => u.email === "fresh@example.com"));
});

test("app: verify returns a Supabase session and whether setup is needed", async () => {
  await post({ email: "alice@example.com", client: "app" });
  let res = await post({ email: "alice@example.com", client: "app", code: "123456" });
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.session.access_token, `access-${ALICE}`);
  assert.equal(body.session.refresh_token, `refresh-${ALICE}`);
  assert.deepEqual(body.user, { id: ALICE, email: "alice@example.com" });
  assert.equal(body.needsSetup, false);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(fake.signIns.length, 0, "the app's sign-in sets no cookies");

  await post({ email: "new@example.com", client: "app" });
  res = await post({ email: "new@example.com", code: "123456" }, { "x-ostracon-client": "android" });
  assert.equal((await json(res)).needsSetup, true);
  void NEW;
});

test("wrong or malformed codes", async () => {
  await post({ email: "alice@example.com", client: "app" });
  let res = await post({ email: "alice@example.com", client: "app", code: "654321" });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).code, "invalid_code");
  res = await post({ email: "alice@example.com", client: "app", code: "12ab56" });
  assert.equal(res.status, 400);
});

test("web: verify signs the browser in (cookies), as the sign-in page does", async () => {
  await post({ email: "alice@example.com" });
  const res = await post({ email: "alice@example.com", code: "123456" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { signedIn: true, needsSetup: false, redirectTo: "/explore" });
  assert.deepEqual(fake.signIns, [ALICE]);
});

test("web requests still need Turnstile; app requests don't", async () => {
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    let res = await post({ email: "alice@example.com", client: "web" });
    assert.equal(res.status, 403);
    assert.equal((await json(res)).code, "turnstile");
    res = await post({ email: "alice@example.com", client: "web", turnstileToken: "" });
    assert.equal(res.status, 403);
    assert.equal(fake.emails.length, 0);

    res = await post({ email: "alice@example.com", client: "app" });
    assert.equal(res.status, 200);
  } finally {
    process.env.NODE_ENV = env;
  }
});

test("bad email and non-JSON bodies", async () => {
  assert.equal((await post({ email: "not an email", client: "app" })).status, 400);
  const res = await route.POST(req("POST", "/api/auth/otp", { raw: "email=a@b.co", headers: { "content-type": "application/x-www-form-urlencoded" } }));
  assert.equal(res.status, 415);
});

test("app limits: 5 an hour per email, 20 an hour per IP", async () => {
  for (let i = 0; i < 5; i++) {
    fake.redis.counts.delete("ratelimit:auth:alice@example.com"); // the 1-minute limit, separately
    assert.equal((await post({ email: "alice@example.com", client: "app" })).status, 200, `request ${i + 1}`);
  }
  fake.redis.counts.delete("ratelimit:auth:alice@example.com");
  let res = await post({ email: "alice@example.com", client: "app" });
  assert.equal(res.status, 429);
  assert.equal(res.headers.get("retry-after"), "3600");

  exhaust("ratelimit:otp-app-ip", "198.51.100.7", 20);
  res = await post({ email: "bob@example.com", client: "app" }, { "cf-connecting-ip": "198.51.100.7" });
  assert.equal(res.status, 429);
  // The same IP limit applies to checking codes from the app.
  res = await post({ email: "bob@example.com", client: "app", code: "123456" }, { "cf-connecting-ip": "198.51.100.7" });
  assert.equal(res.status, 429);
  assert.equal(fake.emails.length, 5);
});

test("the per-email limit also covers checking codes (web and app)", async () => {
  exhaust("ratelimit:auth", "alice@example.com", 5);
  assert.equal((await post({ email: "alice@example.com", code: "123456" })).status, 429);
  assert.equal((await post({ email: "alice@example.com", client: "app", code: "123456" })).status, 429);
});

test("Valkey down: refused with 503 (fails closed)", async () => {
  fake.redis.down = true;
  assert.equal((await post({ email: "alice@example.com", client: "app" })).status, 503);
  assert.equal((await post({ email: "alice@example.com" })).status, 503);
  assert.equal(fake.emails.length, 0);
});
