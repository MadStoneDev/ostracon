import fake from "./state.mjs";
import { createClient } from "./supabase-js.mjs";
export function statelessAuthClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {});
}
export async function completeSignIn(session) {
  fake.signIns.push(session.user.id);
  fake.cookieUser = session.user;
  return { ok: true, userId: session.user.id };
}
export async function recordDevice(userId, deviceId) {
  (fake.devices ??= []).push({ userId, deviceId });
}
