import React from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import ConversationContent from "@/components/messages/conversation-content";
import RequestItem from "@/components/messages/request-item";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  const supabase = await createClient();

  // Get current user
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  // Get user profile
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    console.error("Error fetching profile:", profileError);
    return <div>Error loading profile</div>;
  }

  // Check if the user is a participant in this conversation
  const { data: participant, error: participantError } = await supabase
    .from("conversation_participants")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .single();

  if (participantError) {
    console.error(
      "Error checking conversation participation:",
      participantError,
    );
    return <div>You don't have access to this conversation</div>;
  }

  // A pending group invite: no messages until accepted (the database hides
  // them), so show the invite instead.
  if (participant.status === "pending") {
    const { data: invites } = await supabase.rpc("get_my_group_requests");
    const invite = (
      (invites ?? []) as {
        conversation_id: string;
        title: string | null;
        initiated_by: string | null;
        invited_at: string | null;
        member_ids: string[] | null;
      }[]
    ).find((i) => i.conversation_id === conversationId);

    const memberIds = Array.from(
      new Set(
        [invite?.initiated_by, ...(invite?.member_ids ?? [])].filter(
          (id): id is string => !!id && id !== user.id,
        ),
      ),
    );
    const { data: memberProfiles } = memberIds.length
      ? await supabase
          .from("profiles")
          .select("id, username, avatar_url")
          .in("id", memberIds)
      : { data: [] as { id: string; username: string; avatar_url: string | null }[] };
    const members = memberIds
      .map((id) => memberProfiles?.find((p) => p.id === id))
      .filter((p): p is { id: string; username: string; avatar_url: string | null } => !!p);

    return (
      <div className="h-full flex flex-col">
        <div className="p-4 border-b border-dark/10 dark:border-light/10">
          <h1 className="text-xl font-bold">Group invite</h1>
        </div>
        <RequestItem
          conversationId={conversationId}
          participants={members}
          preview=""
          createdAt={invite?.invited_at ?? null}
          groupInvite={{
            title: invite?.title ?? null,
            inviter:
              members.find((m) => m.id === invite?.initiated_by) ?? null,
          }}
        />
      </div>
    );
  }

  // Get conversation details
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select(
      `
      *,
      conversation_participants!inner (user_id)
    `,
    )
    .eq("id", conversationId)
    .single();

  if (conversationError || !conversation) {
    console.error("Error fetching conversation:", conversationError);
    return <div>Conversation not found</div>;
  }

  // Get all messages for this conversation
  const { data: messages, error: messagesError } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (messagesError) {
    console.error("Error fetching messages:", messagesError);
    return <div>Error loading messages</div>;
  }

  // Get all other participants in this conversation
  const otherUserIds = conversation.conversation_participants
    .filter((p: any) => p.user_id !== user.id)
    .map((p: any) => p.user_id);

  // Get profiles for all other participants
  const { data: otherProfiles, error: otherProfilesError } = await supabase
    .from("profiles")
    .select("id, username, avatar_url")
    .in("id", otherUserIds);

  if (otherProfilesError) {
    console.error("Error fetching other profiles:", otherProfilesError);
    return <div>Error loading user profiles</div>;
  }

  // Check if conversation is muted
  const { data: mutedData } = await supabase
    .from("muted_conversations")
    .select("user_id")
    .eq("user_id", user.id)
    .eq("conversation_id", conversationId)
    .maybeSingle();

  const initialMuted = !!mutedData;

  // Fetch message reactions
  const messageIds = (messages || []).map((m: any) => m.id);
  let reactionsMap: Record<string, { emoji: string; count: number; userReacted: boolean }[]> = {};

  if (messageIds.length > 0) {
    const { data: allReactions } = await supabase
      .from("message_reactions")
      .select("message_id, user_id, emojis")
      .in("message_id", messageIds);

    if (allReactions) {
      // Build reactions map: messageId → { emoji, count, userReacted }[]
      const emojiMap: Record<string, Record<string, { count: number; userReacted: boolean }>> = {};

      allReactions.forEach((r) => {
        if (!emojiMap[r.message_id]) emojiMap[r.message_id] = {};
        const emojis: string[] = r.emojis || [];
        emojis.forEach((emoji: string) => {
          if (!emojiMap[r.message_id][emoji]) {
            emojiMap[r.message_id][emoji] = { count: 0, userReacted: false };
          }
          emojiMap[r.message_id][emoji].count++;
          if (r.user_id === user.id) {
            emojiMap[r.message_id][emoji].userReacted = true;
          }
        });
      });

      Object.entries(emojiMap).forEach(([msgId, emojis]) => {
        reactionsMap[msgId] = Object.entries(emojis).map(([emoji, data]) => ({
          emoji,
          count: data.count,
          userReacted: data.userReacted,
        }));
      });
    }
  }

  // Update last read time for this user
  await supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id);

  // Get conversation name
  let conversationName = conversation.title;

  if (!conversationName && !conversation.is_group) {
    // For DMs, use the other person's username
    conversationName = otherProfiles?.[0]?.username || "Unknown User";
  } else if (!conversationName && conversation.is_group) {
    // For group conversations without a title, list members
    conversationName =
      otherProfiles?.map((p) => p.username).join(", ") || "Group Conversation";
  }

  return (
    <ConversationContent
      currentUser={user}
      currentUserProfile={profile}
      conversation={{
        ...conversation,
        name: conversationName,
        messages: messages || [],
        participants: otherProfiles || [],
      }}
      initialMuted={initialMuted}
      reactionsMap={reactionsMap}
    />
  );
}
