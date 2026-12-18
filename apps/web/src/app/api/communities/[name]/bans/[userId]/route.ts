import { createAdminClient } from "@/utils/supabase/admin";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readJsonBody } from "@/lib/server/api";
import { apiAuth } from "@/lib/server/api-auth";
import { communityRateLimiter } from "@/utils/rate-limit";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

async function resolveCommunityAndRequester(
  supabase: SupabaseClient,
  user: { id: string },
  name: string,
) {
  const { data: community } = await supabase
    .from("communities")
    .select("id, created_by")
    .eq("name", name)
    .single();
  if (!community) return { error: NextResponse.json({ error: "Community not found" }, { status: 404 }) };

  const { data: membership } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .single();

  const isMod =
    membership?.role === "admin" ||
    membership?.role === "moderator" ||
    community.created_by === user.id;

  if (!isMod) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };

  return { user, community };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string; userId: string }> },
) {
  const { name, userId } = await params;
  const auth = await apiAuth(request);
  if ("response" in auth) return auth.response;
  const { supabase } = auth.user;
  const requester = { id: auth.user.userId };
  const resolved = await resolveCommunityAndRequester(supabase, requester, name);
  if ("error" in resolved) return resolved.error;
  const { user, community } = resolved;

  const { success: allowed } = await communityRateLimiter.limit(user.id);
  if (!allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const body = parsed.body as { reason?: unknown; expires_at?: unknown };

  // The Anonymous placeholder isn't a member (report anonymous posts to
  // Ostracon staff, who can see the author).
  if (isAnonymousAuthor(userId)) {
    return NextResponse.json(
      { error: "Anonymous posts can't be banned here; remove the post or report it" },
      { status: 400 },
    );
  }

  // Prevent banning the owner
  if (community.created_by === userId) {
    return NextResponse.json({ error: "Cannot ban the owner" }, { status: 400 });
  }

  // Ban the user and remove them from membership atomically
  const { error: banError } = await createAdminClient()
    .from("community_bans")
    .upsert({
      community_id: community.id,
      user_id: userId,
      banned_by: user.id,
      reason: typeof body.reason === "string" ? body.reason.trim().slice(0, 500) || null : null,
      expires_at: typeof body.expires_at === "string" && body.expires_at ? body.expires_at : null,
    });

  if (banError) {
    return NextResponse.json({ error: banError.message }, { status: 500 });
  }

  await createAdminClient()
    .from("community_members")
    .delete()
    .eq("community_id", community.id)
    .eq("user_id", userId);

  await createAdminClient()
    .from("community_join_requests")
    .delete()
    .eq("community_id", community.id)
    .eq("user_id", userId);

  return NextResponse.json({ status: "banned" });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ name: string; userId: string }> },
) {
  const { name, userId } = await params;
  const auth = await apiAuth(request, { rateLimit: communityRateLimiter, rateLimitKey: "members" });
  if ("response" in auth) return auth.response;
  const { supabase } = auth.user;
  const requester = { id: auth.user.userId };
  const resolved = await resolveCommunityAndRequester(supabase, requester, name);
  if ("error" in resolved) return resolved.error;
  const { community } = resolved;

  const { error } = await createAdminClient()
    .from("community_bans")
    .delete()
    .eq("community_id", community.id)
    .eq("user_id", userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ status: "unbanned" });
}
