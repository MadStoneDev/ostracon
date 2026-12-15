import { NextResponse } from "next/server";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { appealDetail, submitAppeal } from "@/lib/server/appeals";
import { isAppealType } from "@ostracon/shared/appeals";

type Params = { params: Promise<{ type: string; id: string }> };

/**
 * GET /api/appeals/:type/:id: one of your decisions and your appeal, if any.
 * POST `{ "reason": "…" }` (20 to 1,000 characters): appeal it, once.
 * `type` is `flag` (a post) or `report` (your account). Open to suspended
 * and banned accounts (F.28). See docs/api.md › Appeals.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: Params) {
  const { type, id } = await params;
  const auth = await apiAuth(request, { allowRestricted: true, rateLimit: readingRateLimiter, rateLimitKey: "appeals" });
  if ("response" in auth) return auth.response;
  if (!isAppealType(type)) return jsonError("Resolution not found", 404);
  const detail = await appealDetail(auth.user, type, id);
  if (!detail) return jsonError("Resolution not found", 404);
  return NextResponse.json(detail, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, { params }: Params) {
  const { type, id } = await params;
  const auth = await apiAuth(request, { allowRestricted: true, rateLimit: writeRateLimiter, rateLimitKey: "appeals" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  if (!isAppealType(type)) return jsonError("Resolution not found", 404);
  const result = await submitAppeal(auth.user, type, id, parsed.body.reason);
  return result.success ? respond({ success: true, appealed: true }, 201) : respond(result);
}
