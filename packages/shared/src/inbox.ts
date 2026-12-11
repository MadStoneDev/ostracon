/**
 * Wording and sorting for the messages inbox (Inbox.dc.html). Import-free
 * for `node --test`; safe in the browser. No emoji (DESIGN.md).
 */

import { personName as oneName } from "./display-name.ts";

export type InboxMessage = {
  content: string | null;
  created_at: string;
  sender_id: string | null;
  message_type: string;
  is_deleted: boolean | null;
};

export type InboxPerson = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url: string | null;
};

/** The notice posted when someone leaves a group (migration 024): a system message saying "left". */
export function isLeaveNotice(message: Pick<InboxMessage, "message_type" | "content"> | null | undefined): boolean {
  return !!message && message.message_type === "system" && message.content === "left";
}

/** "<name> left", in the conversation and the inbox. */
export function leftGroupText(name: string | null | undefined): string {
  return `${name || "Someone"} left`;
}

/**
 * The notice posted when someone added with "Add people" accepts (migration
 * 025): a system message from the person who joined, content
 * "added:<inviter id>".
 */
export function isAddedNotice(message: Pick<InboxMessage, "message_type" | "content"> | null | undefined): boolean {
  return !!message && message.message_type === "system" && !!message.content?.startsWith("added:");
}

/** Who invited the person in an added notice, or null. */
export function addedNoticeInviterId(message: Pick<InboxMessage, "message_type" | "content"> | null | undefined): string | null {
  if (!isAddedNotice(message)) return null;
  return message!.content!.slice("added:".length) || null;
}

/** A group notice ("<name> left", "<name> added <name>"), shown as a line, not a bubble. */
export function isGroupNotice(message: Pick<InboxMessage, "message_type" | "content"> | null | undefined): boolean {
  return !!message && message.message_type === "system";
}

/**
 * "<inviter> added <name>". With `viewer`, the viewer's own part reads
 * "You" / "you": "You added Sam", "Kai added you".
 */
export function addedGroupText(
  inviter: { id?: string | null; name: string | null | undefined },
  added: { id?: string | null; name: string | null | undefined },
  viewerId?: string | null,
): string {
  const who = viewerId && inviter.id === viewerId ? "You" : inviter.name || "Someone";
  const whom = viewerId && added.id === viewerId ? "you" : added.name || "someone";
  return `${who} added ${whom}`;
}

/**
 * The line a group notice shows in the conversation and the inbox, or null
 * for an ordinary message. `nameOf` gives a member's one name (people who
 * left too).
 */
export function groupNoticeText(
  message: Pick<InboxMessage, "message_type" | "content" | "sender_id"> | null | undefined,
  nameOf: (id: string) => string | null | undefined,
  viewerId?: string | null,
): string | null {
  if (!isGroupNotice(message)) return null;
  const sender = message!.sender_id;
  if (isLeaveNotice(message)) return leftGroupText(sender ? nameOf(sender) : null);
  if (isAddedNotice(message)) {
    const inviter = addedNoticeInviterId(message);
    return addedGroupText(
      { id: inviter, name: inviter ? nameOf(inviter) : null },
      { id: sender, name: sender ? nameOf(sender) : null },
      viewerId,
    );
  }
  return null;
}

/** Members of a conversation still in it (not those who left a group). */
export function currentMembers<T extends { status?: string | null }>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter((r) => r.status !== "left");
}

/**
 * What a message says in a one-line preview. `senderName` is the sender's
 * one name, for "<name> left"; `inviterName` the inviter's, for "<inviter>
 * added <name>".
 */
export function messagePreview(
  message: InboxMessage | null | undefined,
  senderName?: string | null,
  inviterName?: string | null,
): string {
  if (!message) return "No messages yet";
  if (message.is_deleted) return "Message deleted";
  if (isLeaveNotice(message)) return leftGroupText(senderName);
  if (isAddedNotice(message)) return addedGroupText({ name: inviterName }, { name: senderName });
  if (isGroupNotice(message)) return "Message";
  switch (message.message_type) {
    case "image":
      return message.content?.trim() ? `Photo · ${message.content.trim()}` : "Photo";
    case "gif":
      return "GIF";
    case "voice":
      return "Voice message";
    default:
      return message.content?.trim() || "Message";
  }
}

/** The preview line in a chat row: "You: …" when you sent it. */
export function chatRowPreview(
  message: InboxMessage | null | undefined,
  viewerId: string,
  senderName?: string | null,
  inviterName?: string | null,
): string {
  if (message && !message.is_deleted && isAddedNotice(message)) {
    const inviter = addedNoticeInviterId(message);
    return addedGroupText(
      { id: inviter, name: inviterName },
      { id: message.sender_id, name: senderName },
      viewerId,
    );
  }
  const text = messagePreview(message, senderName, inviterName);
  if (isGroupNotice(message)) return text;
  return message && message.sender_id === viewerId ? `You: ${text}` : text;
}

/** The newest message, or null. */
export function latestMessage<T extends InboxMessage>(messages: readonly T[] | null | undefined): T | null {
  let latest: T | null = null;
  for (const m of messages ?? []) {
    if (!latest || new Date(m.created_at).getTime() > new Date(latest.created_at).getTime()) latest = m;
  }
  return latest;
}

/** Unread: someone else sent the newest message after you last read. */
export function isConversationUnread(
  latest: InboxMessage | null,
  viewerId: string,
  lastReadAt: string | null | undefined,
): boolean {
  if (!latest || latest.sender_id === viewerId) return false;
  if (!lastReadAt) return true;
  return new Date(latest.created_at).getTime() > new Date(lastReadAt).getTime();
}

/** A person's one name: their display name, else @handle (display-name.ts). */
export function personName(p: InboxPerson | null | undefined): string {
  if (!p) return "Someone";
  return oneName(p.display_name, p.username);
}

/** A conversation's name: its title, the other person, or the members. */
export function conversationName(
  title: string | null | undefined,
  isGroup: boolean | null | undefined,
  others: readonly (InboxPerson | null | undefined)[],
): string {
  if (title?.trim()) return title.trim();
  const people = others.filter((p): p is InboxPerson => !!p);
  if (!isGroup) return personName(people[0]);
  if (people.length === 0) return "Group chat";
  const names = people.map((p) => personName(p));
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/**
 * The kind line on a request card: "Message request", or for a group
 * invite "Group invite from @bramblewords · 4 people" (everyone, you
 * included).
 */
export function requestKindLine(
  invite: { inviter: InboxPerson | null; memberCount: number } | null | undefined,
): string {
  if (!invite) return "Message request";
  const from = invite.inviter ? ` from ${personName(invite.inviter)}` : "";
  const n = Math.max(invite.memberCount, 2);
  return `Group invite${from} · ${n} people`;
}

/** Everyone in a group you've been invited to: the others plus you. */
export function groupMemberCount(memberIds: readonly (string | null)[] | null | undefined, viewerId: string): number {
  const ids = new Set((memberIds ?? []).filter((id): id is string => !!id && id !== viewerId));
  return ids.size + 1;
}

/** Chat row time: "9:12 am" today, "Yesterday", a weekday this week, else "3 Dec". */
export function inboxTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days <= 0) {
    const h = d.getHours();
    const m = d.getMinutes().toString().padStart(2, "0");
    return `${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}`;
  }
  if (days === 1) return "Yesterday";
  if (days < 7) return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  return d.getFullYear() === now.getFullYear() ? `${d.getDate()} ${month}` : `${d.getDate()} ${month} ${d.getFullYear()}`;
}

/** Messages per page in a conversation (the newest page, then "Load older messages"). */
export const MESSAGE_PAGE_SIZE = 50;

// ---------------------------------------------------------------------------
// New message (NewMessage.dc.html): a full-screen modal on the web and in
// the app. Pick one person for a chat, two or more for a group.

/** The most people one new message can go to (the server's MAX_GROUP_INVITES is higher). */
export const NEW_MESSAGE_MAX_PEOPLE = 10;

/** The most people a group holds: members and invites, not those who left (migration 025). */
export const GROUP_MAX_MEMBERS = 50;

/**
 * How many more people "Add people" can pick for a group of `memberCount`
 * (everyone in it or invited, you included): at most a New message's worth
 * at a time, and never past GROUP_MAX_MEMBERS.
 */
export function addPeopleRoom(memberCount: number): number {
  return Math.max(0, Math.min(NEW_MESSAGE_MAX_PEOPLE, GROUP_MAX_MEMBERS - memberCount));
}

/** The toast after "Add people": how many invites went, and who couldn't be invited. */
export function addPeopleResult(sent: number, refused: readonly { name: string; error: string }[]): string {
  const parts: string[] = [];
  if (sent > 0) parts.push(sent === 1 ? "Invite sent. They'll join once they accept." : `${sent} invites sent. They'll join once they accept.`);
  for (const r of refused) parts.push(`${r.name}: ${r.error}`);
  return parts.join(" ") || "No one was invited.";
}

/** "New message", or "New group" once two or more people are picked. */
export function newMessageHeading(pickedCount: number): string {
  return pickedCount > 1 ? "New group" : "New message";
}

/** Picking someone again takes them off; past the limit nothing is added. */
export function togglePick<T extends { id: string }>(picked: readonly T[], person: T, max = NEW_MESSAGE_MAX_PEOPLE): T[] {
  if (picked.some((p) => p.id === person.id)) return picked.filter((p) => p.id !== person.id);
  if (picked.length >= max) return [...picked];
  return [...picked, person];
}

/**
 * The suggested people: those you follow, then whoever you've messaged,
 * once each (anyone picked stays in the list, ticked), up to `limit`.
 */
export function suggestedPeople<T extends { id: string }>(lists: readonly (readonly T[])[], limit = 12): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    for (const p of list) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Wording the web and the app both show (Inbox.dc.html, Conversation.dc.html).

export const INBOX_WORDS = {
  chatsEmptyTitle: "No conversations yet",
  chatsEmptyBody: "Start one from someone's profile, or with New message, the coral button.",
  requestsIntro: "People you don't follow land here. They can't see you've read it until you accept.",
  requestsEmpty: "No requests right now.",
  messageRequest: "Message request",
  groupInviteBody: "Accept to see the messages and join in.",
  noMessageYet: "No message yet.",
  conversationEmptyTitle: "No messages yet",
  conversationEmptyBody: "Say hello. Take your time.",
  unavailable: "This conversation isn't available.",
  mutedToast: "Conversation muted",
  unmutedToast: "Notifications on for this conversation",
  altTextLabel: "Alt text (optional)",
  leaveGroup: "Leave group",
  leaveConfirmTitle: "Leave this group?",
  leaveConfirmBody:
    "You won't get its messages or notifications any more, and the others will see you left. You can only come back if someone invites you again and you accept.",
  leaveConfirm: "Leave",
  leftToast: "You left the group",
  addPeople: "Add people",
  addPeopleSend: "Send invites",
  addPeopleNote: "Each person gets an invite and joins once they accept. A group holds up to 50 people.",
  addPeopleFull: "This group is full: a group holds up to 50 people.",
  inTheGroup: "In the group",
  invited: "Invited",
  altTextPlaceholder: "Describe the photo for people who can't see it",
} as const;

/** The Decline confirmation on a request card. */
export function declineConfirm(isGroup: boolean, fromUsername: string | null | undefined): { title: string; body: string } {
  if (isGroup) return { title: "Decline this invite?", body: "You won't join the group. The others aren't told." };
  const who = fromUsername ? `@${fromUsername} isn't` : "They aren't";
  return { title: "Decline this request?", body: `The request and its messages are deleted. ${who} told.` };
}

/** The Block confirmation, from a request card or a conversation. `name` is the person's one name. */
export function blockConfirm(name: string, fromRequest: boolean): { title: string; body: string } {
  return {
    title: `Block ${name}?`,
    body: fromRequest
      ? "They can't message you or see your posts, and this request is declined. You can unblock them in Settings."
      : "They can't message you or see your posts. You can unblock them in Settings.",
  };
}
