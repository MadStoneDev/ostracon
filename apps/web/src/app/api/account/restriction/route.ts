import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { restrictionDetails } from "@/lib/server/suspension";
import type { AccountRestriction } from "@ostracon/shared/account-copy";

/**
 * GET /api/account/restriction: why your account is restricted, for the
 * app's suspended page (as the web's /error page): the status, when it
 * ends, the rule broken and the moderator's note (docs/api.md › Account).
 * Open to suspended and banned accounts (that's who needs it); an active
 * account gets status "active" and nulls. Only ever your own.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, {
    allowRestricted: true,
    rateLimit: readingRateLimiter,
    rateLimitKey: "restriction",
  });
  if ("response" in auth) return auth.response;
  const raw = auth.user.profile?.account_status;
  const status: AccountRestriction["status"] =
    raw === "suspended" || raw === "banned" || raw === "deactivated" ? raw : "active";
  let body: AccountRestriction = { status, until: null, rule: null, note: null, since: null };
  if (status === "suspended" || status === "banned") {
    try {
      body = { status, ...(await restrictionDetails(auth.user.userId, status)) };
    } catch (error) {
      console.error("[account/restriction]", error);
    }
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
