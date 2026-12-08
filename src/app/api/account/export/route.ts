import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";

/**
 * GDPR/CCPA-style data export: returns a JSON dump of everything the user
 * authored or that is personally tied to them. Large bundles are streamed
 * as a single JSON response; the browser saves it as a file.
 *
 * Does not include: other users' content (even if directed at this user),
 * auth secrets, or server-side moderation notes.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { success } = await writeRateLimiter.limit(`export:${user.id}`);
  if (!success) {
    return NextResponse.json({ error: "Too many export requests" }, { status: 429 });
  }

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
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("profile_private").select("*").eq("user_id", user.id).maybeSingle(),
    // Their posts, anonymous ones included (fragment_authors is readable by
    // the author only).
    supabase
      .from("fragment_authors")
      .select("fragment_id")
      .eq("user_id", user.id)
      .then(async ({ data: anon }) => {
        const ids = (anon ?? []).map((r) => r.fragment_id as string);
        return supabase
          .from("fragments")
          .select("*")
          .or(ids.length ? `user_id.eq.${user.id},id.in.(${ids.join(",")})` : `user_id.eq.${user.id}`);
      }),
    // Their comments, "Anonymous · author" ones included (comment_authors is
    // readable by the commenter only).
    supabase
      .from("comment_authors")
      .select("comment_id")
      .eq("user_id", user.id)
      .then(async ({ data: anon }) => {
        const ids = (anon ?? []).map((r) => r.comment_id as string);
        return supabase
          .from("fragment_comments")
          .select("*")
          .or(ids.length ? `user_id.eq.${user.id},id.in.(${ids.join(",")})` : `user_id.eq.${user.id}`);
      }),
    supabase.from("fragment_reactions").select("*").eq("user_id", user.id),
    supabase.from("reposts").select("*").eq("user_id", user.id).then(
      (r) => r,
      () => ({ data: null }),
    ),
    supabase.from("follows").select("*").or(`follower_id.eq.${user.id},following_id.eq.${user.id}`),
    supabase.from("blocked_users").select("*").eq("blocker_id", user.id),
    supabase.from("muted_users").select("*").eq("muter_id", user.id),
    supabase.from("saved_fragments").select("*").eq("user_id", user.id),
    supabase.from("conversation_participants").select("conversation_id").eq("user_id", user.id),
    supabase.from("messages").select("*").eq("sender_id", user.id),
    supabase.from("notifications").select("*").eq("user_id", user.id),
    supabase.from("communities").select("*").eq("created_by", user.id),
    supabase.from("community_members").select("*").eq("user_id", user.id),
  ]);

  const bundle = {
    exported_at: new Date().toISOString(),
    user_id: user.id,
    email: user.email,
    profile: profile.data ?? null,
    profile_private: profilePrivate.data ?? null,
    fragments: fragments.data ?? [],
    comments: comments.data ?? [],
    reactions: reactions.data ?? [],
    reposts: (reposts as { data?: unknown[] }).data ?? [],
    follows: follows.data ?? [],
    blocks: blocks.data ?? [],
    mutes: mutes.data ?? [],
    saves: saves.data ?? [],
    conversations: conversations.data ?? [],
    messages_sent: messages.data ?? [],
    notifications: notifications.data ?? [],
    communities_owned: communities.data ?? [],
    community_memberships: communityMemberships.data ?? [],
  };

  const body = JSON.stringify(bundle, null, 2);
  const filename = `ostracon-export-${new Date().toISOString().slice(0, 10)}.json`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
