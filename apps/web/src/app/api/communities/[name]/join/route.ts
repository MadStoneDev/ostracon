import { createAdminClient } from "@/utils/supabase/admin";
import { communityRateLimiter } from "@/utils/rate-limit";
import { NextResponse } from "next/server";
import { apiAuth } from "@/lib/server/api-auth";

/**
 * POST /api/communities/:name/join: join (open community) or ask to join
 * (approval required). Session cookie or Bearer token, with the account
 * rules and the community rate limit (src/lib/server/api-auth.ts).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const auth = await apiAuth(request, { rateLimit: communityRateLimiter });
  if ("response" in auth) return auth.response;
  const { supabase } = auth.user;
  const user = { id: auth.user.userId };

  // Fetch community
  const { data: community, error: communityError } = await supabase
    .from("communities")
    .select("id, join_type")
    .eq("name", name)
    .single();

  if (communityError || !community) {
    return NextResponse.json({ error: "Community not found" }, { status: 404 });
  }

  // Check not banned (non-expired ban blocks joining)
  const { data: ban, error: banError } = await createAdminClient()
    .from("community_bans")
    .select("reason, expires_at")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (banError) {
    console.error("Error checking for a ban:", banError);
    return NextResponse.json({ error: "Failed to join community" }, { status: 500 });
  }

  if (ban) {
    const expired = ban.expires_at && new Date(ban.expires_at) < new Date();
    if (!expired) {
      return NextResponse.json(
        { error: "You are banned from this community" },
        { status: 403 },
      );
    }
    await createAdminClient()
      .from("community_bans")
      .delete()
      .eq("community_id", community.id)
      .eq("user_id", user.id);
  }

  // Check not already a member
  const { data: existingMember } = await supabase
    .from("community_members")
    .select("user_id")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingMember) {
    return NextResponse.json({ error: "Already a member" }, { status: 400 });
  }

  if (community.join_type === "approval_required") {
    // Check no pending request
    const { data: existingRequest } = await supabase
      .from("community_join_requests")
      .select("user_id")
      .eq("community_id", community.id)
      .eq("user_id", user.id)
      .eq("status", "pending")
      .maybeSingle();

    if (existingRequest) {
      return NextResponse.json(
        { error: "You already have a pending request", status: "requested" },
        { status: 400 },
      );
    }

    // Insert join request
    const { error: requestError } = await createAdminClient()
      .from("community_join_requests")
      .insert({
        community_id: community.id,
        user_id: user.id,
        status: "pending",
      });

    if (requestError) {
      console.error("Error creating join request:", requestError);
      return NextResponse.json(
        { error: "Failed to submit join request" },
        { status: 500 },
      );
    }

    return NextResponse.json({ status: "requested" });
  }

  // Only open communities take people straight in.
  if (community.join_type !== "open") {
    return NextResponse.json({ error: "You can't join this community" }, { status: 403 });
  }

  const { error: memberError } = await createAdminClient()
    .from("community_members")
    .insert({
      community_id: community.id,
      user_id: user.id,
      role: "member",
    });

  if (memberError) {
    console.error("Error joining community:", memberError);
    return NextResponse.json(
      { error: "Failed to join community" },
      { status: 500 },
    );
  }

  // member_count is maintained automatically by database trigger
  return NextResponse.json({ status: "joined" });
}

/**
 * DELETE /api/communities/:name/join: leave the community, or withdraw a
 * pending request. Whoever created it can't leave (transfer it first).
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const auth = await apiAuth(request, { rateLimit: communityRateLimiter });
  if ("response" in auth) return auth.response;
  const { supabase } = auth.user;
  const user = { id: auth.user.userId };

  const { data: community } = await supabase
    .from("communities")
    .select("id, created_by")
    .eq("name", name)
    .maybeSingle();
  if (!community) {
    return NextResponse.json({ error: "Community not found" }, { status: 404 });
  }

  // A pending request: withdraw it.
  const { data: removedRequests } = await createAdminClient()
    .from("community_join_requests")
    .delete()
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .select("user_id");
  if (removedRequests && removedRequests.length > 0) {
    return NextResponse.json({ status: "none" });
  }

  if (community.created_by === user.id) {
    return NextResponse.json(
      { error: "You created this community. Transfer it to someone else before leaving." },
      { status: 400 },
    );
  }

  const { data: removed, error } = await createAdminClient()
    .from("community_members")
    .delete()
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .select("user_id");
  if (error) {
    console.error("Error leaving community:", error);
    return NextResponse.json({ error: "Failed to leave community" }, { status: 500 });
  }
  if (!removed || removed.length === 0) {
    return NextResponse.json({ error: "You're not a member" }, { status: 400 });
  }
  // member_count is maintained by a database trigger.
  return NextResponse.json({ status: "none" });
}
