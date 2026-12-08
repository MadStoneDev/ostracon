import React from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import { loadInbox } from "@/lib/server/inbox";
import Inbox from "@/components/messages/inbox";
import MessagesShell from "@/components/messages/messages-shell";

export const metadata = {
  title: "Messages",
  description: "Send and receive private messages with other Ostracon users.",
};

/**
 * Messages (Inbox.dc.html, Conversation.dc.html): the inbox and the open
 * conversation side by side on desktop, one at a time on phone. The inbox
 * is loaded here so it stays put while conversations change, and is
 * fetched again on router.refresh().
 */
export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const result = await loadInbox(supabase, user.id);
  const inbox = "error" in result ? { chats: [], requests: [] } : result;

  return (
    <MessagesShell
      inbox={<Inbox inbox={inbox} currentUser={user} error={"error" in result ? result.error : null} />}
    >
      {children}
    </MessagesShell>
  );
}
