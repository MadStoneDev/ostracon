// Run with: npm test --workspace packages/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_UPLOAD_BYTES,
  sniffImageType,
  uploadFailureMessage,
  uploadKindFor,
  uploadProblem,
} from "../src/uploads.ts";

const bytes = (...b) => new Uint8Array(b);
const asciiBytes = (s) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

test("sniffs images from their first bytes", () => {
  assert.equal(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg");
  assert.equal(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "image/png");
  assert.equal(sniffImageType(asciiBytes("GIF89a")), "image/gif");
  assert.equal(sniffImageType(asciiBytes("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(sniffImageType(asciiBytes("\0\0\0\x18ftypheic")), "image/heic");
  assert.equal(sniffImageType(asciiBytes("<svg xmlns")), null);
  assert.equal(sniffImageType(bytes()), null);
});

test("refuses early: too big, wrong type", () => {
  assert.equal(uploadProblem({ size: MAX_UPLOAD_BYTES + 1, type: "image/jpeg" }, "avatar").code, "too_large");
  assert.match(uploadProblem({ size: MAX_UPLOAD_BYTES + 1, type: "image/jpeg" }, "avatar").message, /too big/);
  assert.equal(uploadProblem({ size: 10, type: "image/heic" }, "avatar").code, "wrong_type");
  assert.match(uploadProblem({ size: 10, type: "image/heic" }, "cover").message, /JPEG, PNG, GIF or WebP/);
  assert.equal(uploadProblem({ size: 10, type: "image/png" }, "cover"), null);
  assert.equal(uploadProblem({ size: 10, type: "audio/mp4" }, "voice"), null);
  assert.equal(uploadProblem({ size: 10, type: "image/png" }, "voice").code, "wrong_type");
  // Unknown size or type: leave it to the server.
  assert.equal(uploadProblem({}, "avatar"), null);
});

test("failure messages say what went wrong", () => {
  assert.match(uploadFailureMessage(400, { code: "too_large" }, "avatar"), /too big/);
  assert.match(uploadFailureMessage(400, { code: "wrong_type" }, "avatar"), /file type/);
  assert.equal(
    uploadFailureMessage(422, { code: "rejected", reasons: ["Nudity detected"] }, "cover"),
    "This image can't be used as your banner: nudity detected.",
  );
  assert.match(uploadFailureMessage(503, { code: "unchecked" }, "avatar"), /couldn't check/);
  assert.match(uploadFailureMessage(500, { code: "storage" }, "avatar"), /couldn't save your photo/);
  assert.match(uploadFailureMessage(0, null, "avatar"), /connection/);
  // No code: by status (a proxy's 413 page, say).
  assert.match(uploadFailureMessage(413, null, "avatar"), /too big/);
  assert.match(uploadFailureMessage(500, { error: "boom" }, "avatar"), /couldn't save/);
});

test("bucket and prefix name one kind", () => {
  assert.equal(uploadKindFor("ostracon-avatars", "avatars"), "avatar");
  assert.equal(uploadKindFor("ostracon-images", "covers"), "cover");
  assert.equal(uploadKindFor("ostracon-images", "voice"), "voice");
  assert.equal(uploadKindFor("ostracon-avatars", "messages"), null);
  assert.equal(uploadKindFor("ostracon-images", ""), null);
});

// F.23: alt text
import { ALT_BADGE, MAX_ALT_TEXT_LENGTH, normaliseAltText } from "../src/uploads.ts";

test("alt text: trimmed, empty is null, capped", () => {
  assert.deepEqual(normaliseAltText("  Two   gulls "), { ok: true, value: "Two gulls" });
  assert.deepEqual(normaliseAltText("   "), { ok: true, value: null });
  assert.deepEqual(normaliseAltText(undefined), { ok: true, value: null });
  assert.equal(normaliseAltText("x".repeat(MAX_ALT_TEXT_LENGTH)).ok, true);
  assert.equal(normaliseAltText("x".repeat(MAX_ALT_TEXT_LENGTH + 1)).ok, false);
  assert.equal(normaliseAltText(42).ok, false);
  assert.equal(ALT_BADGE, "ALT");
});
