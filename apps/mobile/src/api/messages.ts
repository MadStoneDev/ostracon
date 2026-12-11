import type { SupabaseClient } from "@supabase/supabase-js";
import { GIPHY_KEY } from "@/config";
import { uploadFile } from "./upload";
import { addedNoticeInviterId, currentMembers, groupMemberCount, MESSAGE_PAGE_SIZE, personName, type InboxMessage, type InboxPerson } from "@ostracon/shared/inbox";
import { summariseMessageReactions, type MessageReactionCount, type MessageReactionKey, type MessageReactionRow } from "@ostracon/shared/message-reactions";
import type { Api } from "./http";

export type Message = {
  id: string;
  conversation_id: string;
  content: string | null;
  created_at: string;
  sender_id: string | null;
  message_type: string;
  media_url: string | null;
  media_type: string | null;
  /** A photo's alt text (F.23); absent before migration 022. */
  media_alt?: string | null;
  is_deleted: boolean | null;
};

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
  from: InboxPerson | null;
  group: { title: string | null; memberCount: number } | null;
  message: (InboxMessage & { id: string }) | null;
  createdAt: string | null;
};

type Row = Record<string, unknown>;

/** The inbox, as the web's loadInbox() reads it (src/lib/server/inbox.ts). */
export async function loadInbox(supabase: SupabaseClient, userId: string): Promise<{ chats: InboxChat[]; requests: InboxRequest[] }> {
  const [partsRes, groupRes, mutedRes] = await Promise.all([
    supabase.from("conversation_participants").select("conversation_id, last_read_at, status").eq("user_id", userId),
    supabase.rpc("get_my_group_requests"),
    supabase.from("muted_conversations").select("conversation_id").eq("user_id", userId),
  ]);
  if (partsRes.error) throw partsRes.error;
  const parts = (partsRes.data ?? []) as { conversation_id: string; last_read_at: string | null; status: string | null }[];
  const lastRead = new Map(parts.map((p) => [p.conversation_id, p.last_read_at]));
  const ids = parts.filter((p) => p.status !== "pending").map((p) => p.conversation_id);
  const invites = (groupRes.data ?? []) as { conversation_id: string; title: string | null; initiated_by: string | null; invited_at: string | null; member_ids: string[] | null }[];
  const muted = new Set(((mutedRes.data ?? []) as { conversation_id: string }[]).map((m) => m.conversation_id));

  let conversations: Row[] = [];
  if (ids.length) {
    const { data, error } = await supabase
      .from("conversations")
      .select(
        "id, title, is_group, is_accepted, initiated_by, created_at, last_message_at, conversation_participants (user_id, status), messages (id, content, created_at, sender_id, message_type, is_deleted)",
      )
      .in("id", ids)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("created_at", { referencedTable: "messages", ascending: false })
      .limit(1, { referencedTable: "messages" });
    if (error) throw error;
    conversations = (data ?? []) as Row[];
  }

  const personIds = new Set<string>();
  for (const c of conversations) for (const p of (c.conversation_participants as { user_id: string }[]) ?? []) if (p.user_id !== userId) personIds.add(p.user_id);
  for (const g of invites) if (g.initiated_by) personIds.add(g.initiated_by);
  const people = new Map<string, InboxPerson>();
  if (personIds.size) {
    const { data } = await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", [...personIds]);
    for (const p of (data ?? []) as InboxPerson[]) people.set(p.id, p);
  }

  const chats: InboxChat[] = [];
  const requests: InboxRequest[] = invites.map((g) => ({
    id: g.conversation_id,
    from: g.initiated_by ? (people.get(g.initiated_by) ?? null) : null,
    group: { title: g.title, memberCount: groupMemberCount(g.member_ids, userId) },
    message: null,
    createdAt: g.invited_at,
  }));
  for (const c of conversations) {
    const others = currentMembers((c.conversation_participants as { user_id: string; status?: string | null }[]) ?? [])
      .map((p) => p.user_id)
      .filter((id) => id !== userId)
      .map((id) => people.get(id))
      .filter((p): p is InboxPerson => !!p);
    const last = (((c.messages as Row[]) ?? [])[0] ?? null) as (InboxMessage & { id: string }) | null;
    const initiatedBy = c.initiated_by as string | null;
    if (c.is_accepted === false && initiatedBy && initiatedBy !== userId) {
      requests.push({ id: c.id as string, from: people.get(initiatedBy) ?? others[0] ?? null, group: null, message: last, createdAt: last?.created_at ?? (c.created_at as string) ?? null });
      continue;
    }
    chats.push({
      id: c.id as string,
      title: (c.title as string | null) ?? null,
      isGroup: !!c.is_group,
      others,
      lastMessage: last,
      lastSenderName: last?.sender_id ? personName(people.get(last.sender_id) ?? null) || null : null,
      lastInviterName: (() => {
        const inviter = addedNoticeInviterId(last);
        return inviter ? personName(people.get(inviter) ?? null) || null : null;
      })(),
      lastMessageAt: last?.created_at ?? (c.last_message_at as string | null) ?? (c.created_at as string | null) ?? null,
      lastReadAt: lastRead.get(c.id as string) ?? null,
      muted: muted.has(c.id as string),
    });
  }
  chats.sort((a, b) => new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime());
  return { chats, requests };
}

export type ConversationData =
  | { kind: "missing" }
  | { kind: "invite"; request: InboxRequest }
  | {
      kind: "chat";
      id: string;
      title: string | null;
      isGroup: boolean;
      isAccepted: boolean;
      initiatedBy: string | null;
      others: InboxPerson[];
      /** People who left the group, for their old messages and "<name> left". */
      formerMembers: InboxPerson[];
      messages: Message[];
      hasOlder: boolean;
      reactions: Record<string, MessageReactionCount[]>;
      muted: boolean;
    };

/**
 * A conversation: an invite, or the chat with its newest messages. Reads
 * only (the screen marks it read when it's opened), so it can be fetched
 * ahead on press-in. The membership check runs alongside the first reads
 * (row-level security already limits them to members).
 */
export async function loadConversation(supabase: SupabaseClient, userId: string, id: string): Promise<ConversationData> {
  const [{ data: participant }, { data: conversation }, { data: newest }, { data: mutedRow }] = await Promise.all([
    supabase.from("conversation_participants").select("status").eq("conversation_id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("conversations").select("id, title, is_group, is_accepted, initiated_by, conversation_participants!inner (user_id, status)").eq("id", id).maybeSingle(),
    supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: false }).limit(MESSAGE_PAGE_SIZE),
    supabase.from("muted_conversations").select("user_id").eq("user_id", userId).eq("conversation_id", id).maybeSingle(),
  ]);
  if (!participant) return { kind: "missing" };
  if ((participant as { status: string | null }).status === "pending") {
    const { data: invites } = await supabase.rpc("get_my_group_requests");
    const invite = ((invites ?? []) as { conversation_id: string; title: string | null; initiated_by: string | null; invited_at: string | null; member_ids: string[] | null }[]).find(
      (i) => i.conversation_id === id,
    );
    const { data: inviter } = invite?.initiated_by
      ? await supabase.from("profiles").select("id, username, display_name, avatar_url").eq("id", invite.initiated_by).maybeSingle()
      : { data: null };
    return {
      kind: "invite",
      request: {
        id,
        from: (inviter as InboxPerson | null) ?? null,
        group: { title: invite?.title ?? null, memberCount: groupMemberCount(invite?.member_ids, userId) },
        message: null,
        createdAt: invite?.invited_at ?? null,
      },
    };
  }
  if (!conversation) return { kind: "missing" };
  const c = conversation as Row;
  const messages = [...((newest ?? []) as Message[])].reverse();
  const allIds = ((c.conversation_participants as { user_id: string }[]) ?? []).map((p) => p.user_id).filter((x) => x !== userId);
  const otherIds = currentMembers((c.conversation_participants as { user_id: string; status?: string | null }[]) ?? [])
    .map((p) => p.user_id)
    .filter((x) => x !== userId);
  const [{ data: everyone }, reactions] = await Promise.all([
    allIds.length ? supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", allIds) : Promise.resolve({ data: [] }),
    loadReactions(supabase, userId, messages.map((m) => m.id)),
  ]);
  return {
    kind: "chat",
    id,
    title: (c.title as string | null) ?? null,
    isGroup: !!c.is_group,
    isAccepted: c.is_accepted !== false,
    initiatedBy: (c.initiated_by as string | null) ?? null,
    others: ((everyone ?? []) as InboxPerson[]).filter((p) => otherIds.includes(p.id)),
    formerMembers: ((everyone ?? []) as InboxPerson[]).filter((p) => !otherIds.includes(p.id)),
    messages,
    hasOlder: (newest ?? []).length === MESSAGE_PAGE_SIZE,
    reactions,
    muted: !!mutedRow,
  };
}

export async function olderMessages(supabase: SupabaseClient, conversationId: string, before: string): Promise<Message[]> {
  const { data } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .lt("created_at", before)
    .order("created_at", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE);
  return [...((data ?? []) as Message[])].reverse();
}

/** Reactions on these messages; removed ones (removed_at set, migration 017) left out. */
export async function loadReactions(supabase: SupabaseClient, userId: string, messageIds: string[]) {
  if (!messageIds.length) return {};
  const { data } = await supabase
    .from("message_reactions")
    .select("message_id, user_id, emojis, removed_at")
    .in("message_id", messageIds)
    .is("removed_at", null);
  return summariseMessageReactions((data ?? []) as MessageReactionRow[], userId);
}

export function markConversationRead(supabase: SupabaseClient, userId: string, conversationId: string) {
  return supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .then(() => undefined);
}

export type SendResult = { message: Message; showCrisisResources: boolean };

export const messagesApi = {
  send: (api: Api, conversationId: string, body: { content: string | null; messageType: "text" | "image" | "gif" | "voice"; mediaUrl?: string | null; mediaAlt?: string | null }) =>
    api.post<SendResult>(`/api/conversations/${conversationId}/messages`, body),
  remove: (api: Api, id: string) => api.del<{ deleted: boolean }>(`/api/messages/${id}`),
};

/** A photo or voice note into our storage (POST /api/upload, src/api/upload.ts). */
export async function uploadMedia(api: Api, uri: string, kind: "image" | "voice", mime?: string | null): Promise<string> {
  return uploadFile(api, uri, kind === "voice" ? "voice" : "message-image", mime);
}

/**
 * Add (PUT) or take back (DELETE) one of the four reactions:
 * /api/messages/:id/reactions/:key. Answers with the message's reactions
 * afterwards (removed rows left out).
 */
export async function setMessageReaction(api: Api, messageId: string, key: MessageReactionKey, on: boolean): Promise<MessageReactionCount[]> {
  const path = `/api/messages/${encodeURIComponent(messageId)}/reactions/${key}`;
  const r = on ? await api.put<{ reactions?: MessageReactionCount[] }>(path) : await api.del<{ reactions?: MessageReactionCount[] }>(path);
  return r.reactions ?? [];
}

export type RequestAnswer = { group: boolean };

/**
 * Accept a message request or group invite: POST /api/conversations/:id/accept
 * (the web's acceptMessageRequest code). `group` says which kind it was.
 */
export async function acceptRequest(api: Api, conversationId: string): Promise<RequestAnswer> {
  const r = await api.post<{ accepted?: boolean; group?: boolean }>(`/api/conversations/${encodeURIComponent(conversationId)}/accept`);
  return { group: r.group === true };
}

/**
 * Decline: POST /api/conversations/:id/decline. A group invite leaves the
 * group; a 1:1 request is deleted with its messages.
 */
export async function declineRequest(api: Api, conversationId: string): Promise<RequestAnswer> {
  const r = await api.post<{ declined?: boolean; group?: boolean }>(`/api/conversations/${encodeURIComponent(conversationId)}/decline`);
  return { group: r.group === true };
}

/** Mute until unmuted (PUT …/mute), or unmute (DELETE …/mute). Both idempotent. */
export async function setConversationMuted(api: Api, conversationId: string, muted: boolean): Promise<boolean> {
  const path = `/api/conversations/${encodeURIComponent(conversationId)}/mute`;
  const r = muted ? await api.put<{ muted?: boolean }>(path) : await api.del<{ muted?: boolean }>(path);
  return typeof r.muted === "boolean" ? r.muted : muted;
}

export class ConversationError extends Error {}

/**
 * "Add people" (F.26): invite one person into a group you're in, POST
 * /api/conversations/:id/members (the web's inviteToGroupChat code: blocks,
 * who can message them, the message rate limit, 50 people at most). They
 * join once they accept; the group then sees "<you> added <name>".
 */
export async function inviteToGroup(api: Api, conversationId: string, userId: string): Promise<"pending" | "accepted"> {
  const r = await api.post<{ status?: string }>(`/api/conversations/${encodeURIComponent(conversationId)}/members`, { userId });
  return r.status === "accepted" ? "accepted" : "pending";
}

/**
 * Start a chat or a group: POST /api/conversations (the web's
 * createConversation: rate limit, message settings, blocks, group-invite
 * pushes). An existing 1:1 with the person comes back as its id.
 */
export async function startConversation(api: Api, userId: string, participantIds: string[], title: string | null): Promise<string> {
  const others = [...new Set(participantIds.filter((id) => id !== userId))];
  if (!others.length) throw new ConversationError("Pick someone to message.");
  const isGroup = others.length > 1;
  const r = await api.post<{ id: string; existing?: boolean }>("/api/conversations", { participantIds: others, title: isGroup ? title : null, isGroup });
  return r.id;
}

export type Gif = { id: string; url: string; preview: string; width: number; height: number };

/** Giphy search (trending when empty), rated pg-13 as on the web. */
export async function searchGifs(query: string): Promise<Gif[]> {
  if (!GIPHY_KEY) return [];
  const endpoint = query
    ? `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(query)}&limit=24&rating=pg-13`
    : `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_KEY}&limit=24&rating=pg-13`;
  const res = await fetch(endpoint);
  const data = (await res.json()) as { data?: { id: string; images?: Record<string, { url?: string; width?: string; height?: string }> }[] };
  return (data.data ?? [])
    .map((g) => {
      const full = g.images?.original ?? g.images?.downsized;
      const small = g.images?.fixed_width_small ?? g.images?.preview_gif ?? g.images?.downsized;
      return { id: g.id, url: full?.url ?? "", preview: small?.url ?? full?.url ?? "", width: Number(small?.width ?? 100), height: Number(small?.height ?? 100) };
    })
    .filter((g) => g.url);
}
