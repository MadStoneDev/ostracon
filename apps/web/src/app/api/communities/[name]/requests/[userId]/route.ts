import { rpcAs } from "@/lib/server/act-as";
import { readJsonBody } from "@/lib/server/api";
import { apiAuth } from "@/lib/server/api-auth";
import { communityRateLimiter } from "@/utils/rate-limit";
import { NextResponse } from "next/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string; userId: string }> },
) {
  const { name, userId } = await params;
  const auth = await apiAuth(request);
  if ("response" in auth) return auth.response;
  const { supabase } = auth.user;
  const user = { id: auth.user.userId };

  const { success: rateLimitOk } = await communityRateLimiter.limit(user.id);
  if (!rateLimitOk) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  // Fetch community
  const { data: community, error: communityError } = await supabase
    .from("communities")
    .select("id")
    .eq("name", name)
    .single();

  if (communityError || !community) {
    return NextResponse.json({ error: "Community not found" }, { status: 404 });
  }

  // Verify requester is admin or moderator
  const { data: membership } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .single();

  if (!membership || (membership.role !== "admin" && membership.role !== "moderator")) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const body = parsed.body as Record<string, unknown>;
  const approve = body.approve === true;

  // The join request must still exist while we add the member and notify:
  // the database only lets a mod add someone who has a request, and only
  // allows the notification while the request exists. Delete it last.
  const { data: joinRequest } = await supabase
    .from("community_join_requests")
    .select("user_id")
    .eq("community_id", community.id)
    .eq("user_id", userId)
    .eq("status", "pending")
    .maybeSingle();

  if (!joinRequest) {
    return NextResponse.json({ error: "Join request not found" }, { status: 404 });
  }

  if (approve) {
    // Add as member
    const { error: memberError } = await supabase
      .from("community_members")
      .insert({
        community_id: community.id,
        user_id: userId,
        role: "member",
      });

    if (memberError) {
      console.error("Error adding member:", memberError);
      return NextResponse.json(
        { error: "Failed to add member" },
        { status: 500 },
      );
    }

    // member_count is maintained automatically by database trigger
  }

  // Notify the user
  await rpcAs(user.id, "create_notification", {
    p_user_id: userId,
    p_type: approve ? "community_join_approved" : "community_join_rejected",
  });

  // Delete the join request
  const { error: deleteError } = await supabase
    .from("community_join_requests")
    .delete()
    .eq("community_id", community.id)
    .eq("user_id", userId)
    .eq("status", "pending");

  if (deleteError) {
    console.error("Error deleting join request:", deleteError);
    return NextResponse.json(
      { error: "Failed to process request" },
      { status: 500 },
    );
  }

  return NextResponse.json({ status: approve ? "approved" : "rejected" });
}
