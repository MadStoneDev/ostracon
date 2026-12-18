import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { markNotificationsRead } from "@/lib/server/read-marks";

/**
 * POST /api/notifications/read {"ids": [...]} or {"all": true}: mark your
 * notifications read (docs/api.md).
 */
export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "read" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await markNotificationsRead(auth.user.userId, parsed.body.all === true ? "all" : parsed.body.ids));
}
