import { createAdminClient } from "@/utils/supabase/admin";
import { readJsonBody } from "@/lib/server/api";
import { apiAuth } from "@/lib/server/api-auth";
import { communityRateLimiter } from "@/utils/rate-limit";
import { NextResponse } from "next/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  try {
    const { name } = await params;
    const auth = await apiAuth(request, { rateLimit: communityRateLimiter, rateLimitKey: "members" });
    if ("response" in auth) return auth.response;
    const { supabase } = auth.user;
    const user = { id: auth.user.userId };

    // Parse request body
    const parsed = await readJsonBody(request);
    if ("response" in parsed) return parsed.response;
    const body = parsed.body as Record<string, unknown>;
    const newOwnerId = typeof body.newOwnerId === "string" ? body.newOwnerId : null;

    if (!newOwnerId) {
      return NextResponse.json(
        { error: "New owner ID is required" },
        { status: 400 },
      );
    }

    // Fetch community
    const { data: community, error: fetchError } = await supabase
      .from("communities")
      .select("id, created_by")
      .eq("name", name)
      .single();

    if (fetchError || !community) {
      return NextResponse.json(
        { error: "Community not found" },
        { status: 404 },
      );
    }

    // Verify current user is the creator
    if (community.created_by !== user.id) {
      return NextResponse.json(
        { error: "Only the community creator can transfer ownership" },
        { status: 403 },
      );
    }

    // Verify new owner is an admin or moderator
    const { data: newOwnerMembership } = await supabase
      .from("community_members")
      .select("role")
      .eq("community_id", community.id)
      .eq("user_id", newOwnerId)
      .single();

    if (!newOwnerMembership) {
      return NextResponse.json(
        { error: "New owner must be a member of the community" },
        { status: 400 },
      );
    }

    if (
      newOwnerMembership.role !== "admin" &&
      newOwnerMembership.role !== "moderator"
    ) {
      return NextResponse.json(
        { error: "New owner must be an admin or moderator" },
        { status: 400 },
      );
    }

    // Transfer ownership
    const { error: updateCommunityError } = await createAdminClient()
      .from("communities")
      .update({ created_by: newOwnerId })
      .eq("id", community.id)
      .eq("created_by", user.id);

    if (updateCommunityError) {
      console.error("Update community creator error:", updateCommunityError);
      return NextResponse.json(
        { error: "Failed to transfer ownership" },
        { status: 500 },
      );
    }

    // Promote new owner to admin if they're not already
    if (newOwnerMembership.role !== "admin") {
      await createAdminClient()
        .from("community_members")
        .update({ role: "admin" })
        .eq("community_id", community.id)
        .eq("user_id", newOwnerId);
    }

    // Demote old owner to admin (from creator)
    await createAdminClient()
      .from("community_members")
      .update({ role: "admin" })
      .eq("community_id", community.id)
      .eq("user_id", user.id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
