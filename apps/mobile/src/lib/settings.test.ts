/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { filteredTagEntries, nsfwRow, readSettings, settingsToSave, tagError } from "./settings.ts";

test("missing settings read as the web's defaults", () => {
  const s = readSettings(null);
  assert.equal(s.blur_sensitive_content, true);
  assert.equal(s.allow_messages, "followers");
  assert.equal(s.push_notifications.messages, true);
  assert.equal(readSettings({ push_notifications: { messages: false } }).push_notifications.messages, false);
  assert.equal(readSettings({ allow_messages: "anyone?" }).allow_messages, "followers");
  assert.equal(readSettings(null).email_digest_frequency, "never");
  assert.equal(readSettings({ email_digest_frequency: "weekly" }).email_digest_frequency, "weekly");
  // "Show posts I've reacted to" is on unless set to false (migration 024).
  assert.equal(readSettings(null).show_reacted_posts, true);
  assert.equal(readSettings({ show_reacted_posts: false }).show_reacted_posts, false);
});

test("the app never writes the NSFW opt-in or date of birth, and keeps the web's other keys", () => {
  const stored = { email_digest_frequency: "weekly", _version: 1, allow_sensitive_content: true, date_of_birth: "2000-01-01" };
  const saved = settingsToSave(stored, { expand_content_warnings: true });
  assert.equal(saved.email_digest_frequency, "weekly");
  assert.equal(saved._version, 1);
  assert.equal(saved.expand_content_warnings, true);
  assert.ok(!("allow_sensitive_content" in saved));
  assert.ok(!("date_of_birth" in saved));
  const sneaky = settingsToSave({}, { show_nsfw: true } as never);
  assert.ok(!("show_nsfw" in sneaky));
});

test("every server-only key is left out (migration 018), preferences kept", () => {
  const stored = { stripe_customer_id: "cus_1", nsfw_level: 2, is_supporter: true, age_verified: true, blur_sensitive_content: false };
  const saved = settingsToSave(stored, { make_profile_private: true });
  assert.deepEqual(saved, { blur_sensitive_content: false, make_profile_private: true });
});

test("NSFW is read-only in the app", () => {
  assert.equal(nsfwRow(true).value, "On");
  assert.equal(nsfwRow(false).hint, "Web only. Your apps follow this setting.");
});

test("explicit tags can be filtered in the app, listed as hidden until tapped", () => {
  assert.deepEqual(filteredTagEntries(["grief", "kink", "spiders", "slow-burn"], new Set(["slow-burn"])), [
    { slug: "grief", hidden: false },
    { slug: "kink", hidden: true },
    { slug: "spiders", hidden: false },
    { slug: "slow-burn", hidden: true },
  ]);
  assert.equal(tagError("#Spiders", []), null);
  assert.equal(tagError("bdsm", []), null);
  assert.match(tagError("bdsm", ["bdsm"]) ?? "", /already/);
  assert.match(tagError("grief", ["grief"]) ?? "", /already/);
  assert.match(tagError("  ", []) ?? "", /Type/);
  assert.match(tagError("spiders", [], ["spiders"]) ?? "", /already/);
});
