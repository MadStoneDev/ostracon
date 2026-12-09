"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { countUnreadConversations } from "@ostracon/shared/unread-counts";

export type UnreadCounts = { notifications: number; messages: number };

/**
 * Unread notifications and conversations for the signed-in user, kept live
 * over Supabase realtime. Call it once per page (AppNav does) and pass the
 * counts to the rail and the bottom nav: each call opens its own channel.
 */
export function useUnreadCounts(userId: string | null | undefined): UnreadCounts {
  const supabase = useMemo(() => createClient(), []);
  const [notifications, setNotifications] = useState(0);
  const [messages, setMessages] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let alive = true;

    const fetchCounts = async () => {
      const [notifResult, msgResult] = await Promise.all([
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("read", false),
        supabase
          .from("conversation_participants")
          .select("conversation_id, last_read_at, conversations:conversation_id(last_message_at)")
          .eq("user_id", userId),
      ]);
      if (!alive) return;

      setNotifications(notifResult.count || 0);

      const unread = countUnreadConversations(msgResult.data);
      setMessages(unread);
    };

    fetchCounts();

    const channel = supabase
      .channel(`nav-badges:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        () => setNotifications((n) => n + 1),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        fetchCounts();
      })
      .subscribe();

    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [userId, supabase]);

  return { notifications, messages };
}
