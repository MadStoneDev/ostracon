import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Follows, mutes and blocks: direct writes as the account, as the web's
 * server actions do them (api.md: "not locked down yet"). Notifications for
 * follows are created the same way the web does (create_notification()).
 */

export async function follow(supabase: SupabaseClient, viewerId: string, targetId: string) {
  const { error } = await supabase.from("follows").insert({ follower_id: viewerId, following_id: targetId });
  if (error && error.code !== "23505") throw error;
  if (!error) {
    // The web also pushes "new follower" from its server action; the app
    // can't (docs/WEB-CHANGES-NEEDED.md #7).
    await supabase.rpc("create_notification", { p_user_id: targetId, p_type: "follow" });
  }
}

export async function unfollow(supabase: SupabaseClient, viewerId: string, targetId: string) {
  const { error } = await supabase.from("follows").delete().eq("follower_id", viewerId).eq("following_id", targetId);
  if (error) throw error;
}

export async function mute(supabase: SupabaseClient, viewerId: string, targetId: string) {
  const { error } = await supabase.from("muted_users").insert({ muter_id: viewerId, muted_id: targetId });
  if (error && error.code !== "23505") throw error;
}

export async function unmute(supabase: SupabaseClient, viewerId: string, targetId: string) {
  const { error } = await supabase.from("muted_users").delete().eq("muter_id", viewerId).eq("muted_id", targetId);
  if (error) throw error;
}

export async function block(supabase: SupabaseClient, viewerId: string, targetId: string) {
  const { error } = await supabase.from("blocked_users").insert({ blocker_id: viewerId, blocked_id: targetId });
  if (error && error.code !== "23505") throw error;
  // Blocking also unfollows both ways, as on the web.
  await supabase.from("follows").delete().eq("follower_id", viewerId).eq("following_id", targetId);
  await supabase.from("follows").delete().eq("follower_id", targetId).eq("following_id", viewerId);
}

export async function unblock(supabase: SupabaseClient, viewerId: string, targetId: string) {
  const { error } = await supabase.from("blocked_users").delete().eq("blocker_id", viewerId).eq("blocked_id", targetId);
  if (error) throw error;
}
