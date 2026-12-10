import { useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clientFor } from "@/api/supabase";
import { otherAccounts } from "@/lib/accounts";
import { countUnreadConversations, switcherUnread } from "@ostracon/shared/unread-counts";
import { useAccounts } from "./accounts";

type Unread = {
  notifications: number;
  messages: number;
  /** Other signed-in accounts: unread notifications + conversations. */
  others: Record<string, number>;
  refresh: () => void;
};

const Ctx = createContext<Unread>({ notifications: 0, messages: 0, others: {}, refresh: () => {} });

async function countsFor(supabase: SupabaseClient, userId: string) {
  const [n, m] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false),
    supabase
      .from("conversation_participants")
      .select("conversation_id, last_read_at, conversations:conversation_id(last_message_at)")
      .eq("user_id", userId),
  ]);
  return { notifications: n.count ?? 0, messages: countUnreadConversations(m.data) };
}

/** Badge counts for the nav and the account switcher, live over Realtime. */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { current, list, supabase } = useAccounts();
  const [state, setState] = useState({ notifications: 0, messages: 0 });
  const [others, setOthers] = useState<Record<string, number>>({});
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
  }, [list]);

  const refresh = useCallback(async () => {
    if (!supabase || !current) return;
    const mine = countsFor(supabase, current.userId);
    try {
      setState(await mine);
    } catch {
      // Keep the last counts.
    }
    // Other accounts side by side, not one after another.
    const entries = await Promise.all(
      otherAccounts(listRef.current).map(async (a) => {
        try {
          return [a.userId, switcherUnread(await countsFor(clientFor(a.userId), a.userId))] as const;
        } catch {
          return [a.userId, 0] as const;
        }
      }),
    );
    setOthers(Object.fromEntries(entries));
  }, [supabase, current]);

  useEffect(() => {
    if (!supabase || !current) return;
    refresh();
    const channel = supabase
      .channel(`nav-badges:${current.userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${current.userId}` },
        () => setState((s) => ({ ...s, notifications: s.notifications + 1 })),
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => refresh())
      .subscribe();
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => {
      supabase.removeChannel(channel);
      sub.remove();
    };
  }, [supabase, current, refresh]);

  return <Ctx.Provider value={{ ...state, others, refresh }}>{children}</Ctx.Provider>;
}

export function useUnread() {
  return useContext(Ctx);
}

/** Refresh the badges when a screen comes into focus (after reading). */
export function useRefreshUnreadOnFocus() {
  const { refresh } = useUnread();
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
}
