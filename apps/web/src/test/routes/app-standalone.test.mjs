// Run with: npm test. F.37: what the app needs to stand on its own: the
// NSFW switch, the web-only settings, and the Terms and Privacy text.
import "../register.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ALICE, KID, SAM, fake, seed, cookieAs, exhaust, req, json } from "../helpers.mjs";

const nsfw = await import("../../app/api/me/nsfw/route.ts");
const config = await import("../../app/api/app/config/route.ts");
const legal = await import("../../app/api/legal/[doc]/route.ts");
const { setNsfwOptIn } = await import("../../actions/content-settings-actions.ts");
const { saveNsfwOptIn } = await import("../../lib/server/nsfw-opt-in.ts");

const ENV = ["APP_NSFW", "APP_WEB_ONLY_SETTINGS_IOS", "APP_WEB_ONLY_SETTINGS_ANDROID"];
const clean = () => ENV.forEach((k) => delete process.env[k]);
beforeEach(() => {
  seed();
  clean();
});
afterEach(clean);

const row = (id) => fake.db.profile_private.find((p) => p.user_id === id);
const put = (as, showNsfw) => nsfw.PUT(req("PUT", "/api/me/nsfw", { as, body: { showNsfw } }));

test("nsfw: an adult turns it on and off from the app", async () => {
  const on = await put("bearer:alice", true);
  assert.equal(on.status, 200);
  assert.equal((await json(on)).showNsfw, true);
  assert.equal(row(ALICE).show_nsfw, true);
  assert.ok(row(ALICE).show_nsfw_changed_at);
  assert.equal((await put("bearer:alice", false)).status, 200);
  assert.equal(row(ALICE).show_nsfw, false);
});

test("nsfw: signed out, under 21, suspended and rate-limited are refused, and only true or false will do", async () => {
  assert.equal((await nsfw.PUT(req("PUT", "/api/me/nsfw", { body: { showNsfw: true } }))).status, 401);
  assert.equal((await put("bearer:kid", true)).status, 403);
  assert.equal((await put("bearer:sam", true)).status, 403);
  assert.equal((await put("bearer:alice", "yes")).status, 400);
  exhaust("ratelimit:write", `nsfw:${ALICE}`, 20);
  assert.equal((await put("bearer:alice", true)).status, 429);
  for (const id of [ALICE, KID, SAM]) assert.equal(row(id).show_nsfw, false);
});

test("nsfw: the date of birth is checked again when it's saved, for the app and the website", async () => {
  assert.equal((await saveNsfwOptIn(KID, true)).status, 403);
  row(ALICE).date_of_birth = null;
  const missing = await saveNsfwOptIn(ALICE, true);
  assert.match(missing.error, /date of birth/);
  assert.equal((await saveNsfwOptIn(ALICE, false)).success, true, "off is always allowed");
  cookieAs(ALICE);
  assert.equal((await setNsfwOptIn(true)).success, false);
  assert.equal(row(ALICE).show_nsfw, false);
});

test("nsfw: with APP_NSFW=off the app can turn it off but not on; the website still can", async () => {
  process.env.APP_NSFW = "off";
  row(ALICE).show_nsfw = true;
  assert.equal((await put("bearer:alice", false)).status, 200);
  assert.equal((await put("bearer:alice", true)).status, 403);
  assert.equal(row(ALICE).show_nsfw, false);
  cookieAs(ALICE);
  assert.equal((await setNsfwOptIn(true)).success, true);
  assert.equal(row(ALICE).show_nsfw, true);
});

const ask = (client) =>
  config.GET(req("GET", "/api/app/config", { headers: client ? { "x-ostracon-client": client } : {} })).then(json);

test("app config: nothing is web only by default, and no sign-in is needed", async () => {
  for (const client of ["ios", "android", null]) assert.deepEqual(await ask(client), { webOnlySettings: [], adultContent: true });
});

test("app config: each platform gets its own list, read on every request", async () => {
  process.env.APP_WEB_ONLY_SETTINGS_IOS = "nsfw, tags";
  assert.deepEqual((await ask("ios")).webOnlySettings, ["nsfw", "tags"]);
  assert.deepEqual((await ask("android")).webOnlySettings, []);
  process.env.APP_WEB_ONLY_SETTINGS_IOS = "";
  process.env.APP_WEB_ONLY_SETTINGS_ANDROID = "nsfw";
  assert.deepEqual((await ask("ios")).webOnlySettings, []);
  assert.deepEqual((await ask("android")).webOnlySettings, ["nsfw"]);
  assert.deepEqual((await ask(null)).webOnlySettings, []);
});

test("app config: a typo is logged and ignored; APP_NSFW=off hides the switch", async () => {
  process.env.APP_WEB_ONLY_SETTINGS_IOS = "nfsw,people";
  process.env.APP_NSFW = "off";
  const warnings = [];
  const warn = console.warn;
  console.warn = (m) => warnings.push(m);
  try {
    assert.deepEqual(await ask("ios"), { webOnlySettings: ["people"], adultContent: false });
  } finally {
    console.warn = warn;
  }
  assert.ok(warnings.some((w) => /APP_WEB_ONLY_SETTINGS_IOS.*nfsw/.test(w)));
});

test("legal: the Terms and Privacy Policy, signed out too; anything else is 404", async () => {
  const get = (doc) => legal.GET(req("GET", `/api/legal/${doc}`), { params: Promise.resolve({ doc }) });
  const terms = await json(await get("terms"));
  assert.equal(terms.title, "Terms of Service");
  assert.ok(terms.sections.length > 5);
  assert.equal((await json(await get("privacy"))).doc, "privacy");
  assert.equal((await get("cookies")).status, 404);
});
