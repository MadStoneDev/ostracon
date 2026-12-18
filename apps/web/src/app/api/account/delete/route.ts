import { NextResponse } from "next/server";
import { createClient as createCookieClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { accountDataRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody } from "@/lib/server/api";

/**
 * POST /api/account/delete: permanently delete the caller's account
 * (session cookie, or Bearer token from the apps: App Store guideline
 * 5.1.1(v) wants deletion inside the app). Open to suspended, banned and
 * deactivated accounts too.
 *
 * Body must contain { confirm: "<username>" } matching the user's username —
 * cheap friction so nobody hits this by accident.
 *
 * Deletion strategy: delete the profile row (content cascades via ON DELETE),
 * then delete the auth user with the service role so they can't sign back
 * in (that also ends every session, the apps' included). Anything that
 * should survive deletion (moderation audit trail, community handoff) must
 * be migrated first.
 */
export async function POST(request: Request) {
  const auth = await apiAuth(request, {
    allowRestricted: true,
    allowIncomplete: true,
    rateLimit: accountDataRateLimiter,
    rateLimitKey: "delete",
  });
  if ("response" in auth) return auth.response;
  const { userId, supabase, via } = auth.user;

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const confirm = parsed.body.confirm;

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return jsonError("Profile not found", 404);
  if (typeof confirm !== "string" || confirm !== profile.username) {
    return jsonError("Confirmation does not match your username", 400);
  }

  // Refuse if user owns any communities — they must transfer or delete those first.
  const { data: ownedCommunities } = await supabase
    .from("communities")
    .select("name")
    .eq("created_by", userId);
  if (ownedCommunities && ownedCommunities.length > 0) {
    return jsonError("Transfer or delete communities you own before deleting your account.", 409, {
      communities: ownedCommunities.map((c: { name: string }) => c.name),
    });
  }

  // Delete profile row (cascades to fragments, comments, reactions, follows, etc.
  // per the RLS/FK policies).
  const { error: profileErr } = await createAdminClient().from("profiles").delete().eq("id", userId);
  if (profileErr) {
    console.error("[account/delete] profile delete failed:", profileErr);
    return jsonError("We couldn't delete your account. Please try again.", 500);
  }

  // Delete the auth user via service role so they can't sign back in.
  const { error: authErr } = await createAdminClient().auth.admin.deleteUser(userId);
  if (authErr) console.error("[account/delete] auth user delete failed:", authErr);

  // The web's cookies go too; a Bearer token's session ended with the user.
  if (via === "cookie") await (await createCookieClient()).auth.signOut();

  return NextResponse.json({ deleted: true });
}
