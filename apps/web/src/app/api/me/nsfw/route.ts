import { writeRateLimiter } from "@/utils/rate-limit";
import { appHidesNsfw } from "@/lib/server/app-sessions";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { saveNsfwOptIn } from "@/lib/server/nsfw-opt-in";

/**
 * PUT /api/me/nsfw {"showNsfw": true}: Settings › Show NSFW posts in the app
 * (F.37), with the website's rules: 21 or over by the stored date of birth.
 * Refused from the apps while APP_NSFW is "off" (they show none); turning it
 * off always works. See docs/api.md › Settings.
 */
export async function PUT(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "nsfw" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const on = parsed.body.showNsfw;
  if (on === true && appHidesNsfw(request, auth.user)) return jsonError("The app doesn't show NSFW posts right now.", 403);
  return respond(await saveNsfwOptIn(auth.user.userId, on));
}
