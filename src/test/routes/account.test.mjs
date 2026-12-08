// Run with: npm test
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, BOB, SAM, BANNED, fake, seed, cookieAs, exhaust, req, json } from "../helpers.mjs";

const del = await import("../../app/api/account/delete/route.ts");
const exp = await import("../../app/api/account/export/route.ts");

const remove = (body, opts = {}) => del.POST(req("POST", "/api/account/delete", { body, ...opts }));
const exportAs = (as, query = "") => exp.GET(req("GET", `/api/account/export${query}`, { as }));

beforeEach(() => {
  seed();
  fake.db.fragments = [
    { id: "p1", user_id: ALICE, content: "mine" },
    { id: "p2", user_id: BOB, content: "bob's" },
  ];
  fake.db.messages = [
    { id: "m1", sender_id: ALICE, content: "hi" },
    { id: "m2", sender_id: BOB, content: "hello" },
  ];
});

test("signed out: 401", async () => {
  assert.equal((await remove({ confirm: "alice" })).status, 401);
  assert.equal((await exportAs(undefined)).status, 401);
});

test("delete with Bearer (in-app deletion, App Store 5.1.1(v))", async () => {
  const res = await remove({ confirm: "alice" }, { as: "bearer:alice" });
  assert.equal(res.status, 200);
  assert.deepEqual(await json(res), { deleted: true });
  assert.ok(!fake.db.profiles.some((p) => p.id === ALICE));
  assert.deepEqual(fake.deletedAuthUsers, [ALICE]);
  assert.equal(fake.signOuts, 0, "no cookies to clear for the app");
});

test("delete with the cookie signs the browser out", async () => {
  cookieAs(BOB);
  assert.equal((await remove({ confirm: "bob" })).status, 200);
  assert.deepEqual(fake.deletedAuthUsers, [BOB]);
  assert.equal(fake.signOuts, 1);
});

test("another user's data: confirming someone else's username deletes nothing", async () => {
  const res = await remove({ confirm: "bob" }, { as: "bearer:alice" });
  assert.equal(res.status, 400);
  assert.equal(fake.db.profiles.length, 5);
  assert.deepEqual(fake.deletedAuthUsers, []);
});

test("delete: must be JSON with the confirmation; owners of communities are refused", async () => {
  assert.equal((await del.POST(req("POST", "/api/account/delete", { as: "bearer:alice", raw: "confirm=alice", headers: { "content-type": "application/x-www-form-urlencoded" } }))).status, 415);
  assert.equal((await remove({}, { as: "bearer:alice" })).status, 400);
  fake.db.communities = [{ id: "c", name: "night", created_by: ALICE }];
  const res = await remove({ confirm: "alice" }, { as: "bearer:alice" });
  assert.equal(res.status, 409);
  assert.deepEqual((await json(res)).communities, ["night"]);
});

test("suspended and banned accounts can still delete and export (their data)", async () => {
  assert.equal((await exportAs("bearer:sam")).status, 200);
  assert.equal((await remove({ confirm: "sam" }, { as: "bearer:sam" })).status, 200);
  assert.equal((await remove({ confirm: "ban" }, { as: "bearer:ban" })).status, 200);
  assert.deepEqual(fake.deletedAuthUsers, [SAM, BANNED]);
});

test("export with Bearer: a JSON download of your own data only", async () => {
  const res = await exportAs("bearer:alice");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /attachment; filename="ostracon-export-\d{4}-\d\d-\d\d\.json"/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const bundle = await json(res);
  assert.equal(bundle.user_id, ALICE);
  assert.equal(bundle.email, "alice@example.com");
  assert.deepEqual(bundle.fragments.map((f) => f.id), ["p1"]);
  assert.deepEqual(bundle.messages_sent.map((m) => m.id), ["m1"]);
  assert.equal(bundle.profile.username, "alice");
});

test("export with the cookie", async () => {
  cookieAs(BOB);
  const bundle = await json(await exportAs(undefined));
  assert.equal(bundle.user_id, BOB);
  assert.deepEqual(bundle.fragments.map((f) => f.id), ["p2"]);
});

test("export by email: stored privately, a 7-day signed link emailed to the account", async () => {
  const res = await exportAs("bearer:alice", "?format=email");
  assert.equal(res.status, 202);
  const body = await json(res);
  assert.equal(body.emailed, true);
  const days = (Date.parse(body.expiresAt) - Date.now()) / 864e5;
  assert.ok(days > 6.9 && days <= 7, String(days));

  assert.equal(fake.privateObjects.length, 1);
  const [obj] = fake.privateObjects;
  assert.equal(obj.bucket, "ostracon-exports");
  assert.match(obj.key, new RegExp(`^exports/${ALICE}/\\d+-[0-9a-f]{32}\\.json$`));
  assert.equal(JSON.parse(obj.body).user_id, ALICE);

  assert.equal(fake.emails.length, 1);
  const [mail] = fake.emails;
  assert.equal(mail.to, "alice@example.com");
  assert.equal(mail.subject, "Your Ostracon data export");
  assert.ok(mail.text.includes(`https://r2.test/ostracon-exports/${obj.key}?X-Amz-Expires=604800`));
  assert.equal(fake.uploads.length, 0, "nothing goes to the public buckets");
});

test("export: unknown format is 400", async () => {
  assert.equal((await exportAs("bearer:alice", "?format=csv")).status, 400);
});

test("rate limits: 5 an hour each for export and delete; 503 when Valkey is down", async () => {
  exhaust("ratelimit:account-data", `export:${ALICE}`, 5);
  assert.equal((await exportAs("bearer:alice")).status, 429);
  exhaust("ratelimit:account-data", `delete:${ALICE}`, 5);
  assert.equal((await remove({ confirm: "alice" }, { as: "bearer:alice" })).status, 429);
  assert.ok(fake.db.profiles.some((p) => p.id === ALICE));
  fake.redis.down = true;
  assert.equal((await exportAs("bearer:bob")).status, 503);
});
