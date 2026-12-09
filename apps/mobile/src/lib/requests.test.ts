/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptedMessage, conversationRefusal, declinedMessage } from "./requests.ts";

test("accept and decline toasts follow the answer's group flag", () => {
  assert.equal(acceptedMessage(true), "Joined the group");
  assert.equal(acceptedMessage(false), "Accepted");
  assert.equal(declinedMessage(true), "Left the group invite");
  assert.equal(declinedMessage(false), "Request declined");
});

test("404 drops a request card; for a mute it only explains", () => {
  assert.equal(conversationRefusal("accept", 404)?.settle, "gone");
  assert.equal(conversationRefusal("decline", 404)?.settle, "gone");
  assert.equal(conversationRefusal("mute", 404)?.settle, "stay");
  assert.match(conversationRefusal("unmute", 404)!.message, /isn't here any more/);
});

test("400 on decline means it's already accepted", () => {
  assert.deepEqual(conversationRefusal("decline", 400), { message: "You've already accepted this chat, so there's nothing to decline.", settle: "accepted" });
  assert.equal(conversationRefusal("accept", 400), null);
  assert.equal(conversationRefusal("mute", 400)?.settle, "stay");
});

test("403 without a code is the sender's own request; account refusals fall through", () => {
  assert.match(conversationRefusal("accept", 403, { error: "x" })!.message, /You sent this request/);
  assert.equal(conversationRefusal("decline", 403, { error: "Suspended", code: "suspended" }), null);
  assert.equal(conversationRefusal("accept", 429), null);
  assert.equal(conversationRefusal("accept", 500), null);
});
