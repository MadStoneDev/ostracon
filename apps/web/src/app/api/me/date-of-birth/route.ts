import { NextResponse } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { setDateOfBirth } from "@/lib/server/date-of-birth";

/**
 * GET /api/me/date-of-birth: { "dateOfBirth": "1990-03-05" | null }.
 * PUT /api/me/date-of-birth {"dateOfBirth": "YYYY-MM-DD"}: set it once, if
 * it's missing (F.27). A change is 409; under 21 is 400. Works before
 * profile setup is finished (it's what's missing). See docs/api.md › Settings.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { allowIncomplete: true });
  if ("response" in auth) return auth.response;
  return NextResponse.json(
    { dateOfBirth: auth.user.dateOfBirth ? auth.user.dateOfBirth.slice(0, 10) : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const auth = await apiAuth(request, { allowIncomplete: true, rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  if (!("dateOfBirth" in parsed.body)) return jsonError("dateOfBirth is required", 400);
  return respond(await setDateOfBirth(auth.user, parsed.body.dateOfBirth));
}
