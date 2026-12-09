import { NextResponse } from "next/server";

import { apiCaller } from "@/lib/server/api";
import { countUnreadConversations } from "@ostracon/shared/unread-counts";

/**
 * GET /api/account/unread: { notifications, messages } for the caller. The
 * native apps call it with each signed-in account's token to show unread
 * counts in the account switcher. See docs/api.md "Multiple accounts".
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const { supabase, userId } = caller.ctx;
  const [notifications, conversations] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false),
    supabase
      .from("conversation_participants")
      .select("last_read_at, conversations:conversation_id(last_message_at)")
      .eq("user_id", userId),
  ]);
  return NextResponse.json(
    {
      notifications: notifications.count ?? 0,
      messages: countUnreadConversations(conversations.data),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
