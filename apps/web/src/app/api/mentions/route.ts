import { NextResponse } from "next/server";
import { RateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { suggestMentions } from "@/lib/server/mentions";

/**
 * GET /api/mentions?q=sal: people to suggest after "@" in the composer and
 * reply boxes (handles or names starting with q; just "@" lists people you
 * follow). People you follow first; never you, or anyone either of you has
 * blocked. See docs/api.md.
 */
export const dynamic = "force-dynamic";

/** Typing is chatty: a generous limit of its own. */
const mentionRateLimiter = new RateLimiter("ratelimit:mentions", 120, 60_000);

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: mentionRateLimiter });
  if ("response" in auth) return auth.response;
  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (q.length > 31 || !/^@?[A-Za-z0-9_]*$/.test(q)) return jsonError("q must be a handle (letters, numbers, _)", 400);
  const people = await suggestMentions(auth.user, q);
  return NextResponse.json({ people }, { headers: { "Cache-Control": "private, no-store" } });
}
