import { NextResponse } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { loadWelcome, markWelcomed, wasWelcomed } from "@/lib/server/welcome";

/**
 * GET /api/welcome: first run's suggestions (a few active communities to
 * join, a few active people to follow) and whether it was shown already.
 * POST /api/welcome: record that it was shown (once per account).
 * See docs/api.md "First run".
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request);
  if ("response" in auth) return auth.response;
  const { supabase, userId } = auth.user;
  const [data, welcomed] = await Promise.all([loadWelcome(supabase, userId), wasWelcomed(supabase, userId)]);
  return NextResponse.json({ ...data, welcomed }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "welcome" });
  if ("response" in auth) return auth.response;
  const ok = await markWelcomed(auth.user.userId);
  return ok ? NextResponse.json({ welcomed: true }) : jsonError("Couldn't save that", 500);
}
