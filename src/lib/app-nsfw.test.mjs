// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { appNsfwMode, hidesNsfw, tokenSessionId } from "./app-nsfw.ts";

test("APP_NSFW: follow_web by default, off when set; anything else is off", () => {
  assert.equal(appNsfwMode(undefined), "follow_web");
  assert.equal(appNsfwMode(""), "follow_web");
  assert.equal(appNsfwMode("follow_web"), "follow_web");
  assert.equal(appNsfwMode(" FOLLOW_WEB "), "follow_web");
  assert.equal(appNsfwMode("off"), "off");
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(appNsfwMode("on"), "off");
  } finally {
    console.warn = warn;
  }
});

test("only app requests lose NSFW, and only with off", () => {
  assert.equal(hidesNsfw(true, "off"), true);
  assert.equal(hidesNsfw(true, "follow_web"), false);
  assert.equal(hidesNsfw(false, "off"), false, "the web is unaffected");
});

test("tokenSessionId reads a uuid session_id and nothing else", () => {
  const jwt = (claims) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
  const id = "5E550000-0000-4000-8000-000000015001";
  assert.equal(tokenSessionId(jwt({ session_id: id })), id.toLowerCase());
  assert.equal(tokenSessionId(jwt({ session_id: "nope" })), null);
  assert.equal(tokenSessionId(jwt({})), null);
  assert.equal(tokenSessionId("tok-alice"), null);
  assert.equal(tokenSessionId(undefined), null);
});
