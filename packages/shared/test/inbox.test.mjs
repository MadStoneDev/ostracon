// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  chatRowPreview,
  conversationName,
  groupMemberCount,
  inboxTime,
  isConversationUnread,
  latestMessage,
  messagePreview,
  requestKindLine,
} from "../src/inbox.ts";

const msg = (over = {}) => ({
  content: "hello",
  created_at: "2026-12-08T09:12:00Z",
  sender_id: "them",
  message_type: "text",
  is_deleted: false,
  ...over,
});

test("previews name attachments in words, never emoji", () => {
  assert.equal(messagePreview(msg()), "hello");
  assert.equal(messagePreview(msg({ message_type: "gif", content: null })), "GIF");
  assert.equal(messagePreview(msg({ message_type: "voice", content: null })), "Voice message");
  assert.equal(messagePreview(msg({ message_type: "image", content: null })), "Photo");
  assert.equal(messagePreview(msg({ is_deleted: true })), "Message deleted");
  assert.equal(messagePreview(null), "No messages yet");
  for (const t of ["image", "gif", "voice"]) {
    assert.doesNotMatch(messagePreview(msg({ message_type: t })), /\p{Extended_Pictographic}/u);
  }
});

test("your own last message reads 'You: …'", () => {
  assert.equal(chatRowPreview(msg({ sender_id: "me" }), "me"), "You: hello");
  assert.equal(chatRowPreview(msg(), "me"), "hello");
});

test("unread only when someone else wrote after you last read", () => {
  const m = msg();
  assert.equal(isConversationUnread(m, "me", null), true);
  assert.equal(isConversationUnread(m, "me", "2026-12-08T09:00:00Z"), true);
  assert.equal(isConversationUnread(m, "me", "2026-12-08T10:00:00Z"), false);
  assert.equal(isConversationUnread(msg({ sender_id: "me" }), "me", null), false);
  assert.equal(isConversationUnread(null, "me", null), false);
});

test("latest message is the newest by time", () => {
  const a = msg({ created_at: "2026-12-01T00:00:00Z", content: "a" });
  const b = msg({ created_at: "2026-12-05T00:00:00Z", content: "b" });
  assert.equal(latestMessage([b, a]).content, "b");
  assert.equal(latestMessage([]), null);
});

test("group invite line says who invited you and how many people", () => {
  assert.equal(requestKindLine(null), "Message request");
  assert.equal(
    requestKindLine({ inviter: { id: "x", username: "bramblewords", avatar_url: null }, memberCount: 4 }),
    "Group invite from @bramblewords · 4 people",
  );
  assert.equal(groupMemberCount(["a", "b", "c", "me", "a"], "me"), 4);
});

test("conversation names: title, display name, handle, members", () => {
  const sal = { id: "s", username: "saltandsignal", display_name: "Sal Marin", avatar_url: null };
  const juno = { id: "j", username: "juno", avatar_url: null };
  assert.equal(conversationName("Night Shift crew", true, [sal]), "Night Shift crew");
  assert.equal(conversationName(null, false, [sal]), "Sal Marin");
  assert.equal(conversationName(null, false, [juno]), "@juno");
  assert.equal(conversationName(null, true, [sal, juno]), "Sal Marin, @juno");
});

test("inbox times", () => {
  const now = new Date(2026, 11, 8, 15, 0);
  assert.equal(inboxTime(new Date(2026, 11, 8, 9, 12).toISOString(), now), "9:12 am");
  assert.equal(inboxTime(new Date(2026, 11, 7, 22, 0).toISOString(), now), "Yesterday");
  assert.equal(inboxTime(new Date(2026, 11, 7 - 2, 9).toISOString(), now), "Sat");
  assert.equal(inboxTime(new Date(2026, 10, 3, 9).toISOString(), now), "3 Nov");
});
