import React from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import { getRequestUser } from "@/lib/server/request-user";
import NewMessage, { type Person } from "@/components/messages/new-message";
import { suggestedPeople } from "@ostracon/shared/inbox";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";

export const metadata = { title: "New message" };

const PERSON = "id, username, display_name, avatar_url";

/**
 * New message (NewMessage.dc.html): the main button opens it from
 * Messages. Suggested people are those you follow; ?to=handle starts with
 * that person picked.
 */
export default async function NewMessagePage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);
  if (!user) redirect("/auth");
  const { to } = await searchParams;

  const [{ data: follows }, { data: toPerson }] = await Promise.all([
    supabase.from("follows").select("following_id").eq("follower_id", user.id).limit(40),
    to
      ? supabase.from("profiles").select(PERSON).eq("username", to).neq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const ids = (follows ?? []).map((f) => f.following_id).filter((id) => id !== ANONYMOUS_USER_ID);
  const { data: people } = ids.length
    ? await supabase.from("profiles").select(PERSON).in("id", ids).order("username").limit(40)
    : { data: [] };

  return (
    <NewMessage
      userId={user.id}
      suggested={suggestedPeople([(people ?? []) as Person[]])}
      initial={toPerson ? [toPerson as Person] : []}
    />
  );
}
