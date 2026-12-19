"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";

/**
 * What the post menus need to know about the signed-in person's Ostracon+
 * (G.1): whether they're a supporter, and what they've pinned. Read once per
 * page load and shared by every card; only decides what the menu offers, the
 * server checks each perk itself.
 */
type PlusMenu = { supporter: boolean; pinned: ReadonlySet<string> };

const NONE: PlusMenu = { supporter: false, pinned: new Set() };
let state: PlusMenu = NONE;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

function set(next: PlusMenu) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function load(userId: string) {
  const supabase = createClient();
  const [{ data: supporter }, { data: pins }] = await Promise.all([
    supabase.rpc("is_supporter", { p_id: userId }),
    supabase.from("pinned_posts").select("fragment_id").eq("user_id", userId),
  ]);
  if (loadedFor !== userId) return;
  set({ supporter: supporter === true, pinned: new Set((pins ?? []).map((p) => p.fragment_id)) });
}

/** After a pin or unpin is saved. */
export function notePinned(postId: string, on: boolean) {
  const pinned = new Set(state.pinned);
  if (on) pinned.add(postId);
  else pinned.delete(postId);
  set({ ...state, pinned });
}

export function usePlusMenu(userId: string | null | undefined): PlusMenu {
  useEffect(() => {
    if (!userId || loadedFor === userId) return;
    loadedFor = userId;
    load(userId).catch(() => {
      loadedFor = null; // the menu goes without; the next card tries again
    });
  }, [userId]);
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => NONE,
  );
}
