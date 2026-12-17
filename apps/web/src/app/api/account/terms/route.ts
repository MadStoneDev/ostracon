import { rpcAs } from "@/lib/server/act-as";
import { NextResponse } from "next/server";

import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody } from "@/lib/server/api";
import { acceptedCurrentTerms } from "@/lib/server/caller-gate";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";

/**
 * GET /api/account/terms: the current Terms of Service and Privacy Policy
 * versions, and whether the caller has accepted them.
 * POST /api/account/terms { termsVersion, privacyVersion }: accept them (the
 * native apps' /accept-terms). The versions must be the current ones, so the
 * app can't accept a document it didn't show. Both stay open while the
 * Terms are pending (that is what they are for) and to restricted accounts.
 * See docs/api.md "Account rules".
 */
export const dynamic = "force-dynamic";

const OPEN = { allowTermsPending: true, allowRestricted: true } as const;

function versions(accepted: boolean | null) {
  return {
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    termsUrl: "/terms-of-service",
    privacyUrl: "/privacy-policy",
    accepted,
  };
}

export async function GET(request: Request) {
  const auth = await apiAuth(request, OPEN);
  if ("response" in auth) return auth.response;
  const accepted = await acceptedCurrentTerms(auth.user.userId);
  if (accepted === null) return jsonError("Something went wrong. Please try again.", 500);
  return NextResponse.json(versions(accepted), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const auth = await apiAuth(request, { ...OPEN, rateLimit: writeRateLimiter, rateLimitKey: "terms" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { termsVersion, privacyVersion } = parsed.body;
  if (termsVersion !== TERMS_VERSION || privacyVersion !== PRIVACY_VERSION) {
    return jsonError("Those aren't the current Terms. Reload them and try again.", 409, {
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
    });
  }

  // As the user: accept_terms() stamps the time itself (migration 004).
  const { error } = await rpcAs(auth.user.userId, "accept_terms", {
    p_terms_version: TERMS_VERSION,
    p_privacy_version: PRIVACY_VERSION,
  });
  if (error) {
    console.error("[api/account/terms] accept failed:", error.message);
    return jsonError("We couldn't save that. Please try again.", 500);
  }
  return NextResponse.json(versions(true));
}
