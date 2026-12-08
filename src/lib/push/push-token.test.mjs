// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { isPushPlatform, pushTokenProblem } from "./push-token.ts";

test("only web, ios and android", () => {
  assert.equal(isPushPlatform("web"), true);
  assert.equal(isPushPlatform("ios"), true);
  assert.equal(isPushPlatform("android"), true);
  assert.equal(isPushPlatform("expo"), false);
  assert.equal(isPushPlatform(""), false);
  assert.equal(isPushPlatform(undefined), false);
});

test("native tokens are Expo push tokens", () => {
  assert.equal(pushTokenProblem("ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]", "ios"), null);
  assert.equal(pushTokenProblem("ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]", "android"), null);
  assert.match(pushTokenProblem("ExponentPushToken[]", "ios"), /Expo push token/);
  assert.match(pushTokenProblem("fcm:abc", "android"), /Expo push token/);
});

test("web tokens are push subscriptions with an https endpoint", () => {
  assert.equal(pushTokenProblem(JSON.stringify({ endpoint: "https://fcm.googleapis.com/x" }), "web"), null);
  assert.match(pushTokenProblem(JSON.stringify({ endpoint: "http://x" }), "web"), /web push/);
  assert.match(pushTokenProblem("ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]", "web"), /web push/);
  assert.match(pushTokenProblem("", "web"), /required/);
  assert.match(pushTokenProblem("x".repeat(5000), "web"), /too long/);
});
