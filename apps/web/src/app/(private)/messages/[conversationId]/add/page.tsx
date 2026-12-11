import React from "react";
import { notFound, redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import { getRequestUser } from "@/lib/server/request-user";
import NewMessage, { type Person } from "@/components/messages/new-message";
import { currentMembers, suggestedPeople } from "@ostracon/shared/inbox";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";

export const metadata = { title: "Add people" };

const PERSON = "id, username, display_name, avatar_url";

/**
 * Add people to a group (F.26): "Add people" in the conversation menu. The
 * New message picker (NewMessage.dc.html) without the group name or first
 * message; the picked people get an invite they accept
 * (inviteToGroupChat, the same code as POST /api/conversations/:id/members).
 * Only someone in the group opens it; anyone in the group may add people.
 */
export default async function AddPeoplePage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);
  if (!user) redirect("/auth");

  const [{ data: conversation }, { data: follows }] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, is_group, conversation_participants!inner (user_id, status)")
      .eq("id", conversationId)
      .maybeSingle(),
    supabase.from("follows").select("following_id").eq("follower_id", user.id).limit(60),
  ]);
  const rows = (conversation?.conversation_participants ?? []) as { user_id: string; status?: string | null }[];
  const me = rows.find((r) => r.user_id === user.id);
  if (!conversation?.is_group || me?.status !== "accepted") notFound();

  const memberIds = currentMembers(rows).map((r) => r.user_id);
  const ids = (follows ?? [])
    .map((f) => f.following_id)
    .filter((id) => id !== ANONYMOUS_USER_ID && !memberIds.includes(id));
  const { data: people } = ids.length
    ? await supabase.from("profiles").select(PERSON).in("id", ids).order("username").limit(40)
    : { data: [] };

  return (
    <NewMessage
      userId={user.id}
      suggested={suggestedPeople([(people ?? []) as Person[]])}
      addTo={{ conversationId, memberIds }}
    />
  );
}
