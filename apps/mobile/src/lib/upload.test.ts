/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { uploadErrorMessage, uploadPart } from "./upload.ts";

test("upload parts: images keep a type we know, voice notes are M4A", () => {
  assert.deepEqual(uploadPart("avatar", "image/png"), { name: "avatars.png", type: "image/png" });
  assert.deepEqual(uploadPart("cover", "image/JPG"), { name: "covers.jpg", type: "image/jpeg" });
  assert.deepEqual(uploadPart("message-image", null), { name: "messages.jpg", type: "image/jpeg" });
  assert.deepEqual(uploadPart("avatar", "application/x-evil"), { name: "avatars.jpg", type: "image/jpeg" });
  // HEIC is sent as it is: the server says it can't be used.
  assert.deepEqual(uploadPart("avatar", "image/heic"), { name: "avatars.heic", type: "image/heic" });
  assert.deepEqual(uploadPart("voice", "audio/whatever"), { name: "voice.m4a", type: "audio/mp4" });
});

test("upload errors say what went wrong", () => {
  assert.match(uploadErrorMessage("avatar", { status: 413, body: { code: "too_large" } }), /too big/);
  assert.match(uploadErrorMessage("avatar", { status: 415, body: { code: "wrong_type" } }), /file type/);
  assert.match(uploadErrorMessage("cover", { status: 422, body: { code: "rejected", reasons: ["Gore detected"] } }), /banner: gore detected/);
  assert.match(uploadErrorMessage("avatar", "network"), /connection/);
  assert.match(uploadErrorMessage("avatar", "unreadable"), /couldn't open/);
  // Never the generic line.
  assert.doesNotMatch(uploadErrorMessage("avatar", { status: 500, body: {} }), /Something went wrong/);
});
