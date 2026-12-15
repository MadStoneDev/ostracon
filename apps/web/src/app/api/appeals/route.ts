import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listAppealableDecisions } from "@/lib/server/appeals";

/**
 * GET /api/appeals: decisions about your account and posts you can appeal
 * (the website's /appeal; F.28). Open to suspended and banned accounts.
 * See docs/api.md › Appeals.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { allowRestricted: true, rateLimit: readingRateLimiter, rateLimitKey: "appeals" });
  if ("response" in auth) return auth.response;
  try {
    const decisions = await listAppealableDecisions(auth.user);
    const status = auth.user.profile?.account_status;
    return NextResponse.json(
      { accountStatus: typeof status === "string" ? status : "active", decisions },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[appeals]", error);
    return jsonError("Couldn't load your decisions. Please try again.", 500);
  }
}
