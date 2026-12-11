/* eslint-disable @typescript-eslint/no-explicit-any -- embedded rows */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addedNoticeInviterId,
  currentMembers,
  groupMemberCount,
  personName,
  type InboxMessage,
  type InboxPerson,
} from "@ostracon/shared/inbox";

/**
 * The messages inbox (Inbox.dc.html), read as the user (RLS decides what
 * they see). Chats are accepted conversations, newest first; Requests are
 * 1:1 requests from people you don't follow (until you accept) and group
 * invites (the database hides their messages until you accept). Server
 * only.
 */

export type InboxChat = {
  id: string;
  title: string | null;
  isGroup: boolean;
  others: InboxPerson[];
  lastMessage: (InboxMessage & { id: string }) | null;
  /** The last message's sender's one name (for "<name> left"). */
  lastSenderName?: string | null;
  /** Who invited the sender, for "<inviter> added <name>" (migration 025). */
  lastInviterName?: string | null;
  lastMessageAt: string | null;
  lastReadAt: string | null;
  muted: boolean;
};

export type InboxRequest = {
  id: string;
  /** The person who wrote or invited (the one to report or block). */
  from: InboxPerson | null;
  /** Set for a group invite. */
  group: { title: string | null; memberCount: number } | null;
  /** The request's newest message (1:1 requests), for the card and for reporting. */
  message: (InboxMessage & { id: string }) | null;
  createdAt: string | null;
};

export type Inbox = { chats: InboxChat[]; requests: InboxRequest[] };

type GroupRequestRow = {
  conversation_id: string;
  title: string | null;
  initiated_by: string | null;
  invited_at: string | null;
  member_ids: string[] | null;
};

export async function loadInbox(supabase: SupabaseClient, userId: string): Promise<Inbox | { error: string }> {
  const [partsRes, groupRes, mutedRes] = await Promise.all([
    supabase
      .from("conversation_participants")
      .select("conversation_id, last_read_at, status")
      .eq("user_id", userId),
    supabase.rpc("get_my_group_requests"),
    supabase.from("muted_conversations").select("conversation_id").eq("user_id", userId),
  ]);
  if (partsRes.error) {
    console.error("[inbox] participants:", partsRes.error);
    return { error: "Couldn't load your messages" };
  }
  if (groupRes.error) console.error("[inbox] group invites:", groupRes.error);

  const parts = (partsRes.data ?? []) as { conversation_id: string; last_read_at: string | null; status: string | null }[];
  const lastRead = new Map(parts.map((p) => [p.conversation_id, p.last_read_at]));
  const ids = parts.filter((p) => p.status !== "pending").map((p) => p.conversation_id);
  const groupInvites = (groupRes.data ?? []) as GroupRequestRow[];
  const muted = new Set(((mutedRes.data ?? []) as { conversation_id: string }[]).map((m) => m.conversation_id));

  let conversations: any[] = [];
  if (ids.length > 0) {
    // Only each conversation's newest message.
    const { data, error } = await supabase
      .from("conversations")
      .select(
        "id, title, is_group, is_accepted, initiated_by, created_at, last_message_at, conversation_participants (user_id, status), messages (id, content, created_at, sender_id, message_type, is_deleted)",
      )
      .in("id", ids)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("created_at", { referencedTable: "messages", ascending: false })
      .limit(1, { referencedTable: "messages" });
    if (error) {
      console.error("[inbox] conversations:", error);
      return { error: "Couldn't load your messages" };
    }
    conversations = data ?? [];
  }

  const personIds = new Set<string>();
  for (const c of conversations) {
    // Everyone, those who left a group too, for "<name> left".
    for (const p of c.conversation_participants ?? []) if (p.user_id !== userId) personIds.add(p.user_id);
  }
  for (const g of groupInvites) {
    if (g.initiated_by) personIds.add(g.initiated_by);
  }
  const people = new Map<string, InboxPerson>();
  if (personIds.size > 0) {
    const { data } = await supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url")
      .in("id", [...personIds]);
    for (const p of (data ?? []) as InboxPerson[]) people.set(p.id, p);
  }

  const chats: InboxChat[] = [];
  const requests: InboxRequest[] = [];

  // Group invites first: they wait on you.
  for (const g of groupInvites) {
    requests.push({
      id: g.conversation_id,
      from: g.initiated_by ? (people.get(g.initiated_by) ?? null) : null,
      group: { title: g.title, memberCount: groupMemberCount(g.member_ids, userId) },
      message: null,
      createdAt: g.invited_at,
    });
  }

  for (const c of conversations) {
    const others = currentMembers((c.conversation_participants ?? []) as { user_id: string; status?: string | null }[])
      .map((p) => p.user_id)
      .filter((id) => id !== userId)
      .map((id) => people.get(id))
      .filter((p): p is InboxPerson => !!p);
    const last = ((c.messages ?? []) as any[])[0] ?? null;
    const pendingRequest = c.is_accepted === false && c.initiated_by && c.initiated_by !== userId;
    if (pendingRequest) {
      requests.push({
        id: c.id,
        from: people.get(c.initiated_by) ?? others[0] ?? null,
        group: null,
        message: last,
        createdAt: last?.created_at ?? c.created_at ?? null,
      });
      continue;
    }
    chats.push({
      id: c.id,
      title: c.title ?? null,
      isGroup: !!c.is_group,
      others,
      lastMessage: last,
      lastSenderName: last?.sender_id ? personName(people.get(last.sender_id) ?? null) || null : null,
      lastInviterName: (() => {
        const inviter = addedNoticeInviterId(last);
        return inviter ? personName(people.get(inviter) ?? null) || null : null;
      })(),
      lastMessageAt: last?.created_at ?? c.last_message_at ?? c.created_at ?? null,
      lastReadAt: lastRead.get(c.id) ?? null,
      muted: muted.has(c.id),
    });
  }

  chats.sort(
    (a, b) => new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime(),
  );
  return { chats, requests };
}
