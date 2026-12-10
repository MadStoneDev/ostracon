"use client";

import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createClient } from "@/utils/supabase/client";
import { countUnreadConversations } from "@ostracon/shared/unread-counts";

export type UnreadCounts = { notifications: number; messages: number };

/**
 * Unread notifications and conversations for the signed-in user, kept live
 * over Supabase realtime. Each call opens its own channel: the app calls it
 * once, in UnreadCountsProvider (the root layout), and the TopBar's bell,
 * the bottom nav and the rail read the counts with useAppUnreadCounts().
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

const UnreadCountsContext = createContext<UnreadCounts>({ notifications: 0, messages: 0 });

/** One live set of unread counts for the whole page (src/app/layout.tsx). */
export function UnreadCountsProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const counts = useUnreadCounts(userId);
  const value = useMemo(() => counts, [counts.notifications, counts.messages]); // eslint-disable-line react-hooks/exhaustive-deps
  return createElement(UnreadCountsContext.Provider, { value }, children);
}

/** The signed-in account's unread notifications and conversations. */
export function useAppUnreadCounts(): UnreadCounts {
  return useContext(UnreadCountsContext);
}
