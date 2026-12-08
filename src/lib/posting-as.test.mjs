// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { postAsLabel, postingAsLine, replyAsLabel } from "./posting-as.ts";

test("the Post button names who it posts as", () => {
  assert.equal(postAsLabel("saltandsignal", false), "Post as @saltandsignal");
  assert.equal(postAsLabel("saltandsignal", true), "Post anonymously");
  assert.equal(postAsLabel("saltandsignal", false, "Schedule"), "Schedule as @saltandsignal");
  assert.equal(postAsLabel(null, false), "Post");
});

test("the reply box says who you reply as", () => {
  assert.equal(replyAsLabel("nora"), "Reply as @nora");
  assert.equal(replyAsLabel("nora", true), "Reply as Anonymous · author");
  assert.equal(replyAsLabel(undefined), "Reply");
});

test("the composer chip hides the name when anonymous", () => {
  assert.deepEqual(postingAsLine("sal", true), { name: "Anonymous", detail: "only you and staff know" });
  assert.equal(postingAsLine("sal", false).name, "@sal");
  assert.equal(postingAsLine("sal", false, true).detail, "tap to switch account");
});
