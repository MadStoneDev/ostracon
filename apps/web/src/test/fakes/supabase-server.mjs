import { cookieClient } from "./supabase-js.mjs";
export async function createClient() {
  return cookieClient();
}
