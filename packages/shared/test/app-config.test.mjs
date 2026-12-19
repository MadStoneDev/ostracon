// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { WEB_ONLY_SETTINGS, parseWebOnlySettings, readAppConfig } from "../src/app-config.ts";

test("web-only settings: empty by default, trimmed, any case, no repeats, typos apart", () => {
  assert.deepEqual(parseWebOnlySettings(undefined), { keys: [], unknown: [] });
  assert.deepEqual(parseWebOnlySettings(" , "), { keys: [], unknown: [] });
  assert.deepEqual(parseWebOnlySettings("nsfw"), { keys: ["nsfw"], unknown: [] });
  assert.deepEqual(parseWebOnlySettings(" NSFW, tags,nsfw , nfsw"), { keys: ["nsfw", "tags"], unknown: ["nfsw"] });
  assert.deepEqual(parseWebOnlySettings("toString"), { keys: [], unknown: ["tostring"] });
});

test("every key opens a page on the site, and deleting your account can't be sent there", () => {
  for (const path of Object.values(WEB_ONLY_SETTINGS)) assert.match(path, /^\/(settings|appeal)/);
  assert.ok(!("delete_account" in WEB_ONLY_SETTINGS));
});

test("the app reads the server's answer, dropping keys it doesn't know", () => {
  assert.deepEqual(readAppConfig({ webOnlySettings: ["nsfw", "later"], adultContent: false }), { webOnlySettings: ["nsfw"], adultContent: false });
  assert.deepEqual(readAppConfig({ webOnlySettings: [] }), { webOnlySettings: [], adultContent: true });
  assert.equal(readAppConfig({}), null);
  assert.equal(readAppConfig("nsfw"), null);
});
