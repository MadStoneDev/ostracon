import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { randomBytes } from "node:crypto";
import { exportBucket, putPrivateObject, signedDownloadUrl } from "@/lib/r2";
import { sendExportEmail } from "@/lib/email";
import { EXPORT_LINK_DAYS } from "@/lib/account-export-email";

/**
 * GDPR/CCPA-style data export: everything the user authored or that is
 * personally tied to them, read as the user (RLS applies), so it works the
 * same with the session cookie or a Bearer token. Server only.
 *
 * Does not include: other users' content (even if directed at this user),
 * auth secrets, or server-side moderation notes.
 */
export async function buildAccountExport(
  supabase: SupabaseClient,
  userId: string,
  email: string | null,
): Promise<Record<string, unknown>> {
  const [
    profile,
    profilePrivate,
    fragments,
    comments,
    reactions,
    reposts,
    follows,
    blocks,
    mutes,
    saves,
    conversations,
    messages,
    notifications,
    communities,
    communityMemberships,
    pins,
    collections,
    collectionItems,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase.from("profile_private").select("*").eq("user_id", userId).maybeSingle(),
    // Their posts, anonymous ones included (fragment_authors is readable by
    // the author only).
    supabase
      .from("fragment_authors")
      .select("fragment_id")
      .eq("user_id", userId)
      .then(async ({ data: anon }) => {
        const ids = (anon ?? []).map((r: { fragment_id: string }) => r.fragment_id);
        return supabase
          .from("fragments")
          .select("*")
          .or(ids.length ? `user_id.eq.${userId},id.in.(${ids.join(",")})` : `user_id.eq.${userId}`);
      }),
    // Their comments, "Anonymous · author" ones included (comment_authors is
    // readable by the commenter only).
    supabase
      .from("comment_authors")
      .select("comment_id")
      .eq("user_id", userId)
      .then(async ({ data: anon }) => {
        const ids = (anon ?? []).map((r: { comment_id: string }) => r.comment_id);
        return supabase
          .from("fragment_comments")
          .select("*")
          .or(ids.length ? `user_id.eq.${userId},id.in.(${ids.join(",")})` : `user_id.eq.${userId}`);
      }),
    // Closed to clients (migration 032); only their own rows.
    createAdminClient().from("fragment_reactions").select("*").eq("user_id", userId),
    supabase.from("reposts").select("*").eq("user_id", userId).then(
      (r) => r,
      () => ({ data: null }),
    ),
    supabase.from("follows").select("*").or(`follower_id.eq.${userId},following_id.eq.${userId}`),
    supabase.from("blocked_users").select("*").eq("blocker_id", userId),
    supabase.from("muted_users").select("*").eq("muter_id", userId),
    supabase.from("saved_fragments").select("*").eq("user_id", userId),
    supabase.from("conversation_participants").select("conversation_id").eq("user_id", userId),
    supabase.from("messages").select("*").eq("sender_id", userId),
    supabase.from("notifications").select("*").eq("user_id", userId),
    supabase.from("communities").select("*").eq("created_by", userId),
    supabase.from("community_members").select("*").eq("user_id", userId),
    supabase.from("pinned_posts").select("*").eq("user_id", userId),
    supabase.from("saved_collections").select("*").eq("user_id", userId),
    supabase.from("saved_collection_items").select("*").eq("user_id", userId),
  ]);

  return {
    exported_at: new Date().toISOString(),
    user_id: userId,
    email,
    profile: profile.data ?? null,
    profile_private: profilePrivate.data ?? null,
    fragments: fragments.data ?? [],
    comments: comments.data ?? [],
    reactions: reactions.data ?? [],
    reposts: (reposts as { data?: unknown[] | null }).data ?? [],
    follows: follows.data ?? [],
    blocks: blocks.data ?? [],
    mutes: mutes.data ?? [],
    saves: saves.data ?? [],
    conversations: conversations.data ?? [],
    messages_sent: messages.data ?? [],
    notifications: notifications.data ?? [],
    communities_owned: communities.data ?? [],
    community_memberships: communityMemberships.data ?? [],
    pinned_posts: pins.data ?? [],
    saved_collections: collections.data ?? [],
    saved_collection_items: collectionItems.data ?? [],
  };
}

export function exportFilename(now: Date = new Date()): string {
  return `ostracon-export-${now.toISOString().slice(0, 10)}.json`;
}

/**
 * Store the export in the private export bucket and email the account a
 * signed link to it, valid for EXPORT_LINK_DAYS. The key holds a random
 * part, so links can't be guessed from the user id.
 */
export async function emailAccountExport(
  bundle: Record<string, unknown>,
  userId: string,
  email: string,
): Promise<{ expiresAt: Date }> {
  const now = new Date();
  const key = `exports/${userId}/${now.getTime()}-${randomBytes(16).toString("hex")}.json`;
  const bucket = exportBucket();
  await putPrivateObject(bucket, key, JSON.stringify(bundle, null, 2), "application/json", exportFilename(now));
  const seconds = EXPORT_LINK_DAYS * 24 * 60 * 60;
  const link = await signedDownloadUrl(bucket, key, seconds);
  const expiresAt = new Date(now.getTime() + seconds * 1000);
  const sent = await sendExportEmail(email, link, expiresAt);
  if (sent.error) throw new Error(`export email failed: ${sent.error.message ?? String(sent.error)}`);
  return { expiresAt };
}
