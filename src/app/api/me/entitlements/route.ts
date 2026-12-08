import { NextResponse } from "next/server";

import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { entitlementsOf } from "@/lib/server/entitlements";

/**
 * GET /api/me/entitlements: { plus, features } for the caller. Ostracon+
 * perks (`features`, e.g. "schedule") are enforced by the server whatever
 * this says; the apps use it to hide what the account can't use. See
 * docs/api.md "Ostracon+".
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "entitlements" });
  if ("response" in auth) return auth.response;
  return NextResponse.json(await entitlementsOf(auth.user.userId), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
