// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { CHANNEL_FOR, chunk, expoMessage, nativeTitle, pushKind, resultAction } from "./expo-policy.ts";
import { PUSH_SETTING_FOR } from "./push-policy.ts";

test("every push category has an Android channel", () => {
  assert.deepEqual(Object.keys(CHANNEL_FOR).sort(), Object.keys(PUSH_SETTING_FOR).sort());
  assert.equal(CHANNEL_FOR.message, "messages");
  assert.equal(CHANNEL_FOR.message_request, "messages");
  assert.equal(CHANNEL_FOR.reply, "activity");
  assert.equal(CHANNEL_FOR.reaction, "activity");
  assert.equal(CHANNEL_FOR.follow, "activity");
  assert.equal(CHANNEL_FOR.chapter, "stories");
  assert.equal(CHANNEL_FOR.priority_report, "activity");
});

test("a batched push takes its items' category and channel when they agree", () => {
  assert.deepEqual(pushKind(["message", "message"]), { category: "message", channelId: "messages" });
  assert.deepEqual(pushKind(["message", "message_request"]), { category: "summary", channelId: "messages" });
  assert.deepEqual(pushKind(["reply", "follow"]), { category: "summary", channelId: "activity" });
  assert.deepEqual(pushKind(["chapter", "message"]), { category: "summary", channelId: "activity" });
  assert.deepEqual(pushKind(["follow", "priority_report"]), { category: "priority_report", channelId: "activity" });
});

test("shared devices: the title starts with @handle", () => {
  assert.equal(nativeTitle("New message", "sal", false), "New message");
  assert.equal(nativeTitle("New message", "sal", true), "@sal · New message");
  assert.equal(nativeTitle("Ostracon", "sal", true), "@sal");
  assert.equal(nativeTitle("New message", null, true), "New message");
  assert.equal(nativeTitle("x".repeat(300), "sal", true).length, 200);
});

test("the Expo message carries userId, the channel and the thread", () => {
  const msg = expoMessage({
    token: "ExponentPushToken[abcdefghij]",
    userId: "u1",
    username: "sal",
    sharedDevice: true,
    payload: { title: "Bo", body: "New message", url: "/messages/c1", tag: "conv:c1" },
    kind: { category: "message", channelId: "messages" },
  });
  assert.deepEqual(msg, {
    to: "ExponentPushToken[abcdefghij]",
    title: "@sal · Bo",
    body: "New message",
    data: { url: "/messages/c1", userId: "u1", category: "message" },
    sound: "default",
    channelId: "messages",
    threadId: "conv:c1",
    priority: "high",
  });
});

test("tickets and receipts: DeviceNotRegistered drops the token; other errors are logged", () => {
  assert.deepEqual(resultAction({ status: "ok", id: "t" }), { kind: "ok" });
  assert.deepEqual(resultAction({ status: "error", details: { error: "DeviceNotRegistered" } }), { kind: "drop_token" });
  for (const error of ["MessageTooBig", "MessageRateExceeded", "InvalidCredentials"]) {
    assert.deepEqual(resultAction({ status: "error", message: "x", details: { error } }), { kind: "log", error });
  }
  assert.deepEqual(resultAction({ status: "error", message: "boom" }), { kind: "log", error: "boom" });
});

test("chunks of 100", () => {
  const out = chunk(Array.from({ length: 250 }, (_, i) => i), 100);
  assert.deepEqual(out.map((c) => c.length), [100, 100, 50]);
});
