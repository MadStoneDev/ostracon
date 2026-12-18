import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { saveSettings } from "@/lib/server/settings";

/** PUT /api/me/settings {"settings": {...}}: save your settings, the whole object (docs/api.md). */
export async function PUT(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "settings" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await saveSettings(auth.user.userId, parsed.body.settings));
}
