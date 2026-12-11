// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  addPeopleResult,
  addPeopleRoom,
  addedGroupText,
  addedNoticeInviterId,
  GROUP_MAX_MEMBERS,
  groupNoticeText,
  isAddedNotice,
  isGroupNotice,
  blockConfirm,
  declineConfirm,
  chatRowPreview,
  conversationName,
  groupMemberCount,
  inboxTime,
  isConversationUnread,
  latestMessage,
  messagePreview,
  NEW_MESSAGE_MAX_PEOPLE,
  newMessageHeading,
  requestKindLine,
  suggestedPeople,
  togglePick,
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

test("new message: the heading says group from two people", () => {
  assert.equal(newMessageHeading(0), "New message");
  assert.equal(newMessageHeading(1), "New message");
  assert.equal(newMessageHeading(2), "New group");
});

test("new message: picking toggles, up to the limit", () => {
  const a = { id: "a" }, b = { id: "b" };
  assert.deepEqual(togglePick([], a), [a]);
  assert.deepEqual(togglePick([a, b], a), [b]);
  const full = Array.from({ length: NEW_MESSAGE_MAX_PEOPLE }, (_, i) => ({ id: `p${i}` }));
  assert.equal(togglePick(full, { id: "x" }).length, NEW_MESSAGE_MAX_PEOPLE);
  assert.equal(togglePick(full, full[0]).length, NEW_MESSAGE_MAX_PEOPLE - 1, "taking someone off still works at the limit");
});

test("new message: suggestions are followed people then chats, once each", () => {
  const follows = [{ id: "a" }, { id: "b" }];
  const chats = [{ id: "b" }, { id: "c" }];
  assert.deepEqual(suggestedPeople([follows, chats]).map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(suggestedPeople([follows, chats], 2).map((p) => p.id), ["a", "b"]);
});

test("decline and block confirmations", () => {
  assert.equal(declineConfirm(false, "sal").body, "The request and its messages are deleted. @sal isn't told.");
  assert.equal(declineConfirm(false, null).body, "The request and its messages are deleted. They aren't told.");
  assert.equal(declineConfirm(true, "sal").title, "Decline this invite?");
  assert.equal(blockConfirm("Sal Marin", false).title, "Block Sal Marin?");
  assert.match(blockConfirm("Sal", true).body, /this request is declined/);
  assert.doesNotMatch(blockConfirm("Sal", false).body, /request/);
});

test("added notice: \"<inviter> added <name>\", with You / you for the viewer", () => {
  const added = msg({ message_type: "system", content: "added:kai", sender_id: "sam" });
  assert.equal(isAddedNotice(added), true);
  assert.equal(isGroupNotice(added), true);
  assert.equal(isAddedNotice(msg()), false);
  assert.equal(addedNoticeInviterId(added), "kai");
  const names = { kai: "Kai", sam: "Sam" };
  const nameOf = (id) => names[id] ?? null;
  assert.equal(groupNoticeText(added, nameOf), "Kai added Sam");
  assert.equal(groupNoticeText(added, nameOf, "kai"), "You added Sam");
  assert.equal(groupNoticeText(added, nameOf, "sam"), "Kai added you");
  assert.equal(groupNoticeText(added, () => null), "Someone added someone");
  assert.equal(groupNoticeText(msg({ message_type: "system", content: "left", sender_id: "sam" }), nameOf), "Sam left");
  assert.equal(groupNoticeText(msg(), nameOf), null);
  assert.equal(addedGroupText({ name: "Kai" }, { name: "Sam" }), "Kai added Sam");
});

test("added notice in the inbox: never \"You:\", and names both people", () => {
  const added = msg({ message_type: "system", content: "added:kai", sender_id: "sam" });
  assert.equal(chatRowPreview(added, "me", "Sam", "Kai"), "Kai added Sam");
  assert.equal(chatRowPreview(added, "kai", "Sam", null), "You added Sam");
  assert.equal(chatRowPreview(added, "sam", null, "Kai"), "Kai added you");
  assert.equal(messagePreview(added, "Sam", "Kai"), "Kai added Sam");
  assert.equal(messagePreview(msg({ message_type: "system", content: "something new" })), "Message");
});

test("add people: up to a New message's worth at a time, and 50 in a group", () => {
  assert.equal(GROUP_MAX_MEMBERS, 50);
  assert.equal(addPeopleRoom(3), NEW_MESSAGE_MAX_PEOPLE);
  assert.equal(addPeopleRoom(45), 5);
  assert.equal(addPeopleRoom(50), 0);
  assert.equal(addPeopleRoom(60), 0);
  assert.deepEqual(togglePick([{ id: "a" }], { id: "b" }, addPeopleRoom(49)), [{ id: "a" }]);
});

test("add people: the toast says what went and what didn't", () => {
  assert.equal(addPeopleResult(1, []), "Invite sent. They'll join once they accept.");
  assert.equal(addPeopleResult(2, []), "2 invites sent. They'll join once they accept.");
  assert.equal(
    addPeopleResult(1, [{ name: "Sam", error: "This user isn't accepting messages" }]),
    "Invite sent. They'll join once they accept. Sam: This user isn't accepting messages",
  );
  assert.equal(addPeopleResult(0, []), "No one was invited.");
});
