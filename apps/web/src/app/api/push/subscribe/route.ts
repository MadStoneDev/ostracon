import { createAdminClient } from "@/utils/supabase/admin";
import { NextResponse } from "next/server";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody } from "@/lib/server/api";
import { pushRateLimiter } from "@/utils/rate-limit";
import { isPushPlatform, pushTokenProblem } from "@/lib/push/push-token";

/**
 * POST /api/push/subscribe: register this device's push token for the
 * caller (session cookie or Bearer token). `platform` is `web` (default),
 * `ios` or `android`. One device may hold rows for several accounts (one per
 * signed-in account); registering again only refreshes `last_used_at`.
 */
export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: pushRateLimiter });
  if ("response" in auth) return auth.response;
  const { userId } = auth.user;

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { token, platform = "web" } = parsed.body;

  if (!isPushPlatform(platform)) {
    return jsonError("platform must be web, ios or android", 400);
  }
  const problem = pushTokenProblem(token, platform);
  if (problem) return jsonError(problem, 400);

  const { error } = await createAdminClient().from("push_tokens").upsert(
    {
      user_id: userId,
      token: token as string,
      platform,
      last_used_at: new Date().toISOString(),
    },
    { onConflict: "user_id,token" },
  );
  if (error) {
    console.error("Error saving push token:", error);
    return jsonError("Failed to save push subscription", 500);
  }

  return NextResponse.json({ success: true });
}

/**
 * DELETE /api/push/subscribe: remove the caller's row for this token (the
 * app calls it before signing an account out), or with {"all": true} every
 * device's (Sign out everywhere). Other accounts on the same
 * device keep theirs. Open to restricted accounts, before the Terms are
 * accepted and to aal1 sessions, so signing out always works.
 */
export async function DELETE(request: Request) {
  const auth = await apiAuth(request, {
    rateLimit: pushRateLimiter,
    allowRestricted: true,
    allowIncomplete: true,
    allowLowAssurance: true,
  });
  if ("response" in auth) return auth.response;
  const { userId } = auth.user;

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { token, all } = parsed.body;
  if (all !== true && (typeof token !== "string" || !token)) {
    return jsonError("Push token is required", 400);
  }

  const removal = createAdminClient().from("push_tokens").delete().eq("user_id", userId);
  const { error } = await (all === true ? removal : removal.eq("token", token as string));
  if (error) {
    console.error("Error removing push token:", error);
    return jsonError("Failed to remove push subscription", 500);
  }

  return NextResponse.json({ success: true });
}
