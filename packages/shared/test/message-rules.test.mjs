// Run with: npm test (node --test with type stripping; no extra packages).
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  validateOutgoingMessage,
  isOwnUpload,
  isOwnProfileImageUpload,
  isGiphyUrl,
  isAllowedUploadPrefix,
  isMessageReportReason,
  MAX_MESSAGE_LENGTH,
} from "../src/message-rules.ts";

const R2 = "https://cdn.example.com";
const USER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const ctx = { userId: USER, r2PublicUrl: R2 };
const ownImage = `${R2}/ostracon-images/messages/${USER}/1700000000-abc123.jpg`;
const ownVoice = `${R2}/ostracon-images/voice/${USER}/1700000000-abc123.mp3`;

test("text messages are trimmed and need content", () => {
  const r = validateOutgoingMessage({ content: "  hi  ", messageType: "text" }, ctx);
  assert.deepEqual(r, {
    ok: true,
    message: { content: "hi", messageType: "text", mediaUrl: null, mediaType: null },
  });
  assert.equal(validateOutgoingMessage({ content: "   ", messageType: "text" }, ctx).ok, false);
  assert.equal(validateOutgoingMessage({ content: null, messageType: "text" }, ctx).ok, false);
});

test("text messages can't carry media", () => {
  const r = validateOutgoingMessage(
    { content: "hi", messageType: "text", mediaUrl: ownImage },
    ctx,
  );
  assert.equal(r.ok, false);
});

test("message length is capped", () => {
  const ok = validateOutgoingMessage(
    { content: "x".repeat(MAX_MESSAGE_LENGTH), messageType: "text" },
    ctx,
  );
  assert.equal(ok.ok, true);
  const tooLong = validateOutgoingMessage(
    { content: "x".repeat(MAX_MESSAGE_LENGTH + 1), messageType: "text" },
    ctx,
  );
  assert.equal(tooLong.ok, false);
});

test("unknown and system message types are refused", () => {
  for (const messageType of ["system", "file", "", "TEXT"]) {
    assert.equal(validateOutgoingMessage({ content: "x", messageType }, ctx).ok, false);
  }
});

test("images must be the sender's own moderated DM upload", () => {
  const r = validateOutgoingMessage(
    { content: null, messageType: "image", mediaUrl: ownImage },
    ctx,
  );
  assert.equal(r.ok, true);
  assert.equal(r.message.mediaType, "image/jpeg");

  const refused = [
    `${R2}/ostracon-images/messages/${OTHER}/a.jpg`, // someone else's
    `${R2}/ostracon-images/photos/${USER}/a.jpg`, // not the DM prefix
    `${R2}/ostracon-avatars/messages/${USER}/a.jpg`, // wrong bucket
    `https://evil.example.com/ostracon-images/messages/${USER}/a.jpg`, // other host
    `${R2}/ostracon-images/messages/${USER}/../../photos/${USER}/a.jpg`,
    `${R2}/ostracon-images/messages/${USER}/%2e%2e/x.jpg`,
    `${R2}/ostracon-images/messages/${USER}/`, // no file
    `${R2}/ostracon-images/messages/${USER}/a.jpg?x=1`,
    "javascript:alert(1)",
    "not a url",
    "",
  ];
  for (const mediaUrl of refused) {
    const res = validateOutgoingMessage({ content: null, messageType: "image", mediaUrl }, ctx);
    assert.equal(res.ok, false, mediaUrl);
  }
});

test("voice must be the sender's own voice upload", () => {
  assert.equal(
    validateOutgoingMessage({ content: null, messageType: "voice", mediaUrl: ownVoice }, ctx).ok,
    true,
  );
  assert.equal(
    validateOutgoingMessage({ content: null, messageType: "voice", mediaUrl: ownImage }, ctx).ok,
    false,
  );
});

test("an image URL can't be sent as a GIF to skip moderation", () => {
  assert.equal(
    validateOutgoingMessage({ content: null, messageType: "gif", mediaUrl: ownImage }, ctx).ok,
    false,
  );
  const gif = validateOutgoingMessage(
    { content: "lol", messageType: "gif", mediaUrl: "https://media2.giphy.com/media/abc/giphy.gif" },
    ctx,
  );
  assert.equal(gif.ok, true);
  assert.equal(gif.message.mediaType, "image/gif");
});

test("giphy check is strict about host and scheme", () => {
  assert.equal(isGiphyUrl("https://media.giphy.com/a.gif"), true);
  assert.equal(isGiphyUrl("https://giphy.com/a.gif"), true);
  assert.equal(isGiphyUrl("http://media.giphy.com/a.gif"), false);
  assert.equal(isGiphyUrl("https://giphy.com.evil.example/a.gif"), false);
  assert.equal(isGiphyUrl("https://evilgiphy.com/a.gif"), false);
});

test("own-upload check needs a configured R2 URL", () => {
  assert.equal(isOwnUpload(ownImage, "", "messages", USER), false);
  assert.equal(isOwnUpload(ownImage, R2, "messages", ""), false);
});

test("own-upload check works when the R2 URL has a path", () => {
  const base = "https://cdn.example.com/r2";
  assert.equal(
    isOwnUpload(`${base}/ostracon-images/messages/${USER}/a.jpg`, base, "messages", USER),
    true,
  );
  assert.equal(
    isOwnUpload(`https://cdn.example.com/ostracon-images/messages/${USER}/a.jpg`, base, "messages", USER),
    false,
  );
});

test("upload prefixes are an allowlist", () => {
  for (const p of ["", "avatars", "covers", "photos", "messages", "voice"]) {
    assert.equal(isAllowedUploadPrefix(p), true, p);
  }
  for (const p of ["messages/x", "../messages", "Messages", "other"]) {
    assert.equal(isAllowedUploadPrefix(p), false, p);
  }
});

test("report reasons match the database list", () => {
  // Keep in step with report_message() in supabase/migrations/002_dm_safety.sql.
  const dbReasons = [
    "harassment", "threat", "sexual", "self_harm", "spam", "privacy", "underage", "other",
  ];
  for (const r of dbReasons) assert.equal(isMessageReportReason(r), true, r);
  assert.equal(isMessageReportReason("nope"), false);
  assert.equal(isMessageReportReason(undefined), false);
});

test("profile image uploads: own avatar, cover or photo only", () => {
  assert.equal(
    isOwnProfileImageUpload(`${R2}/ostracon-avatars/avatars/${USER}/1-a.jpg`, R2, USER),
    true,
  );
  assert.equal(
    isOwnProfileImageUpload(`${R2}/ostracon-images/covers/${USER}/1-a.jpg`, R2, USER),
    true,
  );
  assert.equal(
    isOwnProfileImageUpload(`${R2}/ostracon-images/photos/${USER}/1-a.jpg`, R2, USER),
    true,
  );
  // Someone else's, a DM image, another host, or no R2 URL configured.
  assert.equal(
    isOwnProfileImageUpload(`${R2}/ostracon-images/photos/${OTHER}/1-a.jpg`, R2, USER),
    false,
  );
  assert.equal(
    isOwnProfileImageUpload(`${R2}/ostracon-images/messages/${USER}/1-a.jpg`, R2, USER),
    false,
  );
  assert.equal(
    isOwnProfileImageUpload(`https://evil.example/ostracon-images/photos/${USER}/1-a.jpg`, R2, USER),
    false,
  );
  assert.equal(
    isOwnProfileImageUpload(`${R2}/ostracon-images/photos/${USER}/1-a.jpg`, "", USER),
    false,
  );
});

test("outgoing: an image can carry alt text; other types can't", () => {
  const ctx = { userId: "u1", r2PublicUrl: "https://cdn.test" };
  const img = validateOutgoingMessage(
    { content: null, messageType: "image", mediaUrl: "https://cdn.test/messages/u1/a.jpg", mediaAlt: "  A cat  " },
    ctx,
  );
  if (img.ok) assert.equal(img.message.mediaAlt, "A cat");
  const gif = validateOutgoingMessage(
    { content: null, messageType: "gif", mediaUrl: "https://media.giphy.com/media/abc/giphy.gif", mediaAlt: "ignored" },
    ctx,
  );
  if (gif.ok) assert.equal(gif.message.mediaAlt, null);
  const long = validateOutgoingMessage(
    { content: null, messageType: "image", mediaUrl: "https://cdn.test/messages/u1/a.jpg", mediaAlt: "x".repeat(1001) },
    ctx,
  );
  assert.equal(long.ok, false);
});
