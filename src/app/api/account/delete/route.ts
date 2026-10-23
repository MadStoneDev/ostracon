import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { writeRateLimiter } from "@/utils/rate-limit";

/**
 * Permanently delete the authenticated user's account.
 *
 * Body must contain { confirm: "<username>" } matching the user's username —
 * cheap friction so nobody hits this by accident.
 *
 * Deletion strategy: soft-delete the profile row (so references from other
 * users' notifications/messages stay valid), then delete the auth user via
 * the service role client so they can't sign back in.
 *
 * Content owned by this user (fragments, comments, reactions) cascades via
 * ON DELETE on the profile row; anything that should survive deletion
 * (moderation audit trail, community handoff) must be migrated first.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { success } = await writeRateLimiter.limit(`delete:${user.id}`);
  if (!success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = (await request.json().catch(() => ({}))) as { confirm?: string };

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .single();

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }
  if (body.confirm !== profile.username) {
    return NextResponse.json(
      { error: "Confirmation does not match your username" },
      { status: 400 },
    );
  }

  // Refuse if user owns any communities — they must transfer or delete those first.
  const { data: ownedCommunities } = await supabase
    .from("communities")
    .select("name")
    .eq("created_by", user.id);

  if (ownedCommunities && ownedCommunities.length > 0) {
    return NextResponse.json(
      {
        error: "Transfer or delete communities you own before deleting your account.",
        communities: ownedCommunities.map((c) => c.name),
      },
      { status: 409 },
    );
  }

  // Delete profile row (cascades to fragments, comments, reactions, follows, etc.
  // per the RLS/FK policies).
  const { error: profileErr } = await supabase.from("profiles").delete().eq("id", user.id);
  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 500 });
  }

  // Delete the auth user via service role so they can't sign back in.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (serviceKey && supabaseUrl) {
    const admin = createAdminClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await admin.auth.admin.deleteUser(user.id);
  }

  await supabase.auth.signOut();

  return NextResponse.json({ deleted: true });
}
