// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  SERVER_ONLY_SETTING_KEYS,
  SERVER_ONLY_SETTING_PREFIXES,
  isServerOnlySettingKey,
  refusedSettingKeys,
  withoutServerOnlySettings,
} from "../src/settings-server-only.ts";

const MIGRATION = readFileSync(
  new URL("../../../supabase/migrations/018_comment_likes_settings.sql", import.meta.url),
  "utf8",
);

const PREFERENCES = [
  "blur_sensitive_content",
  "expand_content_warnings",
  "content_tag_blocklist",
  "content_tag_mutelist",
  "make_profile_private",
  "allow_messages",
  "email_notifications",
  "push_notifications",
  "email_digest_frequency",
  "_version",
];

test("the NSFW opt-in, age, moderation, billing and Ostracon+ keys are server-only", () => {
  for (const key of [
    "allow_sensitive_content",
    "show_nsfw",
    "date_of_birth",
    "age_verified",
    "account_status",
    "suspended_until",
    "stripe_customer_id",
    "is_supporter",
    "ostracon_plus",
    "plus_until",
    "moderation_note",
    "billing_email",
  ]) {
    assert.equal(isServerOnlySettingKey(key), true, key);
  }
});

test("every preference the web and the app save stays writable", () => {
  // src/data/defaults/settings.ts (less date_of_birth, which is a column) and
  // the app's AppSettings (apps/mobile/src/lib/settings.ts).
  for (const key of PREFERENCES) assert.equal(isServerOnlySettingKey(key), false, key);
  assert.equal(isServerOnlySettingKey("ageless"), false);
  assert.equal(isServerOnlySettingKey("messages"), false);
});

test("the list matches the database's (migration 018)", () => {
  const sqlKeys = MIGRATION.match(/settings_key_is_server_only[\s\S]*?ARRAY\[([\s\S]*?)\]\)/)[1];
  const listed = [...sqlKeys.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...SERVER_ONLY_SETTING_KEYS].sort());
  const sqlPrefixes = MIGRATION.match(/LIKE ANY \(ARRAY\[([\s\S]*?)\]\)/)[1];
  const prefixes = [...sqlPrefixes.matchAll(/'([a-z_]+)\\_%'/g)].map((m) => `${m[1]}_`);
  assert.deepEqual([...prefixes].sort(), [...SERVER_ONLY_SETTING_PREFIXES].sort());
});

test("withoutServerOnlySettings keeps preferences only", () => {
  assert.deepEqual(
    withoutServerOnlySettings({
      blur_sensitive_content: false,
      allow_sensitive_content: true,
      date_of_birth: "1990-01-01",
      push_notifications: { replies: false },
    }),
    { blur_sensitive_content: false, push_notifications: { replies: false } },
  );
});

test("refusedSettingKeys: adding or changing is refused; unchanged or dropped is fine", () => {
  const stored = { date_of_birth: "1990-01-01", allow_messages: "everyone" };
  assert.deepEqual(refusedSettingKeys({ ...stored, allow_messages: "none" }, stored), []);
  assert.deepEqual(refusedSettingKeys({ allow_messages: "none" }, stored), []);
  assert.deepEqual(refusedSettingKeys({ ...stored, date_of_birth: "2015-01-01" }, stored), ["date_of_birth"]);
  assert.deepEqual(refusedSettingKeys({ show_nsfw: true }, null), ["show_nsfw"]);
});
