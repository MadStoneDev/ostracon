import type { SupabaseClient } from "@supabase/supabase-js";
import { GIPHY_KEY } from "@/config";
import { uploadName } from "@/lib/chat";
import { groupMemberCount, MESSAGE_PAGE_SIZE, type InboxMessage, type InboxPerson } from "@/lib/shared/inbox";
import { summariseMessageReactions, type MessageReactionCount, type MessageReactionKey, type MessageReactionRow } from "@/lib/shared/message-reactions";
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
  is_deleted: boolean | null;
};

export type InboxChat = {
  id: string;
  title: string | null;
  isGroup: boolean;
  others: InboxPerson[];
  lastMessage: (InboxMessage & { id: string }) | null;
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
        "id, title, is_group, is_accepted, initiated_by, created_at, last_message_at, conversation_participants (user_id), messages (id, content, created_at, sender_id, message_type, is_deleted)",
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
    const others = ((c.conversation_participants as { user_id: string }[]) ?? [])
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
      messages: Message[];
      hasOlder: boolean;
      reactions: Record<string, MessageReactionCount[]>;
      muted: boolean;
    };

export async function loadConversation(supabase: SupabaseClient, userId: string, id: string): Promise<ConversationData> {
  const { data: participant } = await supabase.from("conversation_participants").select("status").eq("conversation_id", id).eq("user_id", userId).maybeSingle();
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
  const [{ data: conversation }, { data: newest }, { data: mutedRow }] = await Promise.all([
    supabase.from("conversations").select("id, title, is_group, is_accepted, initiated_by, conversation_participants!inner (user_id)").eq("id", id).single(),
    supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: false }).limit(MESSAGE_PAGE_SIZE),
    supabase.from("muted_conversations").select("user_id").eq("user_id", userId).eq("conversation_id", id).maybeSingle(),
  ]);
  if (!conversation) return { kind: "missing" };
  const c = conversation as Row;
  const messages = [...((newest ?? []) as Message[])].reverse();
  const otherIds = ((c.conversation_participants as { user_id: string }[]) ?? []).map((p) => p.user_id).filter((x) => x !== userId);
  const [{ data: others }, reactions] = await Promise.all([
    otherIds.length ? supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", otherIds) : Promise.resolve({ data: [] }),
    loadReactions(supabase, userId, messages.map((m) => m.id)),
  ]);
  markConversationRead(supabase, userId, id);
  return {
    kind: "chat",
    id,
    title: (c.title as string | null) ?? null,
    isGroup: !!c.is_group,
    isAccepted: c.is_accepted !== false,
    initiatedBy: (c.initiated_by as string | null) ?? null,
    others: (others ?? []) as InboxPerson[],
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
  send: (api: Api, conversationId: string, body: { content: string | null; messageType: "text" | "image" | "gif" | "voice"; mediaUrl?: string | null }) =>
    api.post<SendResult>(`/api/conversations/${conversationId}/messages`, body),
  remove: (api: Api, id: string) => api.del<{ deleted: boolean }>(`/api/messages/${id}`),
};

/** A photo or voice note into our storage (POST /api/upload). */
export async function uploadMedia(api: Api, uri: string, kind: "image" | "voice", mime?: string | null): Promise<string> {
  const { name, type } = uploadName(kind, mime);
  const form = new FormData();
  form.append("file", { uri, name, type } as unknown as Blob);
  form.append("bucket", "ostracon-images");
  form.append("prefix", kind === "voice" ? "voice" : "messages");
  const r = await api.upload<{ url: string }>("/api/upload", form);
  return r.url;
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

/** Accept a request or group invite, as the web's acceptMessageRequest does. */
export async function acceptRequest(supabase: SupabaseClient, userId: string, conversationId: string) {
  const { data: m } = await supabase.from("conversation_participants").select("status").eq("conversation_id", conversationId).eq("user_id", userId).maybeSingle();
  if (!m) throw new Error("Not a participant");
  if ((m as { status: string | null }).status === "pending") {
    const { error } = await supabase.from("conversation_participants").update({ status: "accepted" }).eq("conversation_id", conversationId).eq("user_id", userId).eq("status", "pending");
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from("conversations").update({ is_accepted: true }).eq("id", conversationId);
  if (error) throw error;
}

/** Decline: leave a group invite, or delete a 1:1 request. */
export async function declineRequest(supabase: SupabaseClient, userId: string, conversationId: string) {
  const { data: m } = await supabase.from("conversation_participants").select("status").eq("conversation_id", conversationId).eq("user_id", userId).maybeSingle();
  if (!m) throw new Error("Not a participant");
  const { error } =
    (m as { status: string | null }).status === "pending"
      ? await supabase.from("conversation_participants").delete().eq("conversation_id", conversationId).eq("user_id", userId)
      : await supabase.from("conversations").delete().eq("id", conversationId);
  if (error) throw error;
}

export async function setConversationMuted(supabase: SupabaseClient, userId: string, conversationId: string, muted: boolean) {
  const { error } = muted
    ? await supabase.from("muted_conversations").upsert({ user_id: userId, conversation_id: conversationId, muted_until: null }, { onConflict: "user_id,conversation_id" })
    : await supabase.from("muted_conversations").delete().eq("user_id", userId).eq("conversation_id", conversationId);
  if (error) throw error;
}

export class ConversationError extends Error {}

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
