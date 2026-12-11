// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { messageAsLabel, postAsLabel, postingAsLine, replyAsLabel } from "../src/posting-as.ts";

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
  assert.deepEqual(postingAsLine("sal", true), { name: "Anonymous", detail: "from @sal · only you and staff know" });
  assert.deepEqual(postingAsLine(null, true), { name: "Anonymous", detail: "only you and staff know" });
  assert.equal(postingAsLine("sal", false).name, "@sal");
  assert.equal(postingAsLine("sal", false, true).detail, "tap to switch account");
});

test("the composer chip shows the display name over the handle (Write.dc.html)", () => {
  assert.deepEqual(postingAsLine("saltandsignal", false, true, "Sal Marin"), {
    name: "Sal Marin",
    detail: "@saltandsignal · tap to switch account",
  });
  assert.deepEqual(postingAsLine("saltandsignal", false, false, "Sal Marin"), { name: "Sal Marin", detail: "@saltandsignal" });
  assert.equal(postingAsLine("sal", false, false, "  ").name, "@sal");
});

test("the message box says who you message as", () => {
  assert.equal(messageAsLabel("saltandsignal"), "Message as @saltandsignal");
  assert.equal(messageAsLabel(null), "Message");
});
