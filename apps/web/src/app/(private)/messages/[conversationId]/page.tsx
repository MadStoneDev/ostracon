import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IconChevronLeft } from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/server";
import ConversationContent from "@/components/messages/conversation-content";
import RequestCard from "@/components/messages/request-card";
import { INBOX_WORDS, MESSAGE_PAGE_SIZE, conversationName, currentMembers, groupMemberCount } from "@ostracon/shared/inbox";
import { summariseMessageReactions } from "@ostracon/shared/message-reactions";

type Person = { id: string; username: string; display_name: string | null; avatar_url: string | null };

function Unavailable({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <p className="text-ui-lg text-pencil">{children}</p>
      <Link href="/messages" className="text-ui text-coral-ink underline-offset-2 hover:underline">
        Back to messages
      </Link>
    </div>
  );
}

export default async function ConversationPage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, { data: participant }] = await Promise.all([
    supabase.from("profiles").select("username, avatar_url").eq("id", user.id).single(),
    supabase
      .from("conversation_participants")
      .select("status")
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (!profile) return <Unavailable>We couldn&apos;t load your profile. Try again.</Unavailable>;
  if (!participant) return <Unavailable>{INBOX_WORDS.unavailable}</Unavailable>;

  // A pending group invite: no messages until accepted (the database hides
  // them), so show the invite.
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
    const { data: inviter } = invite?.initiated_by
      ? await supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url")
          .eq("id", invite.initiated_by)
          .maybeSingle()
      : { data: null };

    return (
      <div className="flex flex-1 flex-col gap-4 p-3 lg:p-6">
        <div className="flex items-center gap-1">
          <Link
            href="/messages"
            aria-label="Back to messages"
            className="press -ml-2 grid size-11 place-items-center rounded-full hover:bg-sand lg:hidden"
          >
            <IconChevronLeft size={22} aria-hidden="true" />
          </Link>
          <h1 className="font-reading text-h2 font-medium">Group invite</h1>
        </div>
        <ul className="max-w-lg">
          <RequestCard
            currentUser={user}
            request={{
              id: conversationId,
              from: (inviter as Person | null) ?? null,
              group: {
                title: invite?.title ?? null,
                memberCount: groupMemberCount(invite?.member_ids, user.id),
              },
              message: null,
              createdAt: invite?.invited_at ?? null,
            }}
          />
        </ul>
      </div>
    );
  }

  const [{ data: conversation }, { data: newest }, { data: mutedRow }] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, title, is_group, is_accepted, initiated_by, conversation_participants!inner (user_id, status)")
      .eq("id", conversationId)
      .single(),
    // The newest page; older ones load on request.
    supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_PAGE_SIZE),
    supabase
      .from("muted_conversations")
      .select("user_id")
      .eq("user_id", user.id)
      .eq("conversation_id", conversationId)
      .maybeSingle(),
  ]);

  if (!conversation) return <Unavailable>{INBOX_WORDS.unavailable}</Unavailable>;

  const messages = [...(newest ?? [])].reverse();
  const rows = conversation.conversation_participants as { user_id: string; status?: string | null }[];
  // Everyone's names (people who left too, for their messages and "<name> left").
  const allIds = rows.map((p) => p.user_id).filter((id) => id !== user.id);
  const otherIds = currentMembers(rows)
    .map((p) => p.user_id)
    .filter((id) => id !== user.id);

  const [{ data: everyone }, { data: reactionRows }] = await Promise.all([
    allIds.length
      ? supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", allIds)
      : Promise.resolve({ data: [] as Person[] }),
    messages.length
      ? supabase
          .from("message_reactions")
          .select("message_id, user_id, emojis")
          .in("message_id", messages.map((m) => m.id))
          .is("removed_at", null)
      : Promise.resolve({ data: [] as { message_id: string; user_id: string; emojis: string[] | null }[] }),
  ]);

  const participants = ((everyone ?? []) as Person[]).filter((p) => otherIds.includes(p.id));
  const formerMembers = ((everyone ?? []) as Person[]).filter((p) => !otherIds.includes(p.id));

  // Opening it marks it read.
  await supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id);

  return (
    <ConversationContent
      key={conversationId}
      currentUser={user}
      currentUserProfile={{ username: profile.username, avatar_url: profile.avatar_url }}
      conversation={{
        id: conversation.id,
        title: conversation.title,
        is_group: conversation.is_group,
        name: conversationName(conversation.title, conversation.is_group, participants),
        messages,
        participants,
        formerMembers,
      }}
      initialMuted={!!mutedRow}
      reactionsMap={summariseMessageReactions(reactionRows ?? [], user.id)}
      hasOlder={messages.length === MESSAGE_PAGE_SIZE}
      waitingOnMe={!conversation.is_group && conversation.is_accepted === false && !!conversation.initiated_by && conversation.initiated_by !== user.id}
    />
  );
}
