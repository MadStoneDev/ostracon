import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { SUPABASE_KEY, SUPABASE_URL } from "@/config";
import { sessionKey } from "@/lib/accounts";
import { supabaseStorage } from "@/lib/secure-storage";
import { wipeAccountCache } from "@/state/cache";
import { CLIENT_HEADERS } from "./client";

/**
 * One Supabase client per signed-in account, each with its own session in
 * SecureStore (key ostracon.session.<userId>). Reads go straight to Supabase
 * with that account's token (row-level security decides what it sees);
 * writes go through the API (src/api/http.ts).
 */
const clients = new Map<string, SupabaseClient>();

export function clientFor(userId: string): SupabaseClient {
  let client = clients.get(userId);
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        storage: supabaseStorage(),
        storageKey: sessionKey(userId),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: { headers: CLIENT_HEADERS },
    });
    clients.set(userId, client);
    // Signed out from elsewhere ("Sign out everywhere", a revoked session):
    // what this account saw is wiped too.
    client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") wipeAccountCache(userId);
    });
  }
  return client;
}

/** Forget an account's client (after sign-out). */
export function dropClient(userId: string) {
  const client = clients.get(userId);
  if (client) {
    client.auth.stopAutoRefresh();
    client.removeAllChannels();
  }
  clients.delete(userId);
}

/** Refresh tokens only while the app is in front (Supabase's RN advice). */
let current: string | null = null;
export function setForegroundClient(userId: string | null) {
  if (current && current !== userId) clients.get(current)?.auth.stopAutoRefresh();
  current = userId;
  if (userId && AppState.currentState === "active") clientFor(userId).auth.startAutoRefresh();
}
AppState.addEventListener("change", (state) => {
  if (!current) return;
  const client = clients.get(current);
  if (!client) return;
  if (state === "active") client.auth.startAutoRefresh();
  else client.auth.stopAutoRefresh();
});
