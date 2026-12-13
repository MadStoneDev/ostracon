import { NextResponse } from "next/server";
import { supportRateLimiter } from "@/utils/rate-limit";
import { apiAuth, rateLimitResponse } from "@/lib/server/api-auth";
import { jsonError, readJsonBody } from "@/lib/server/api";
import { emailSupportMessage, SUPPORT_SEND_FAILED, SUPPORT_TOO_MANY } from "@/lib/server/support";
import { validateSupportMessage } from "@ostracon/shared/support";

/**
 * POST /api/support {"name", "username"?, "email", "reason", "message"}: the
 * app's Help screen contact form (F.27). The website's form does the same
 * with Turnstile; here the signed-in session stands in for it. Open to
 * suspended and banned accounts (they're the ones who need to appeal) and
 * before the Terms are accepted. 3 messages per 10 minutes per account, and
 * per email address. See docs/api.md › Help.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await apiAuth(request, { allowRestricted: true, rateLimit: supportRateLimiter });
  if ("response" in auth) {
    // The gate's 429 says "slow down"; say why for this form.
    if (auth.response.status === 429) return jsonError(SUPPORT_TOO_MANY, 429);
    return auth.response;
  }
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;

  const validated = validateSupportMessage({
    name: typeof parsed.body.name === "string" ? parsed.body.name : "",
    username: typeof parsed.body.username === "string" ? parsed.body.username : "",
    email: typeof parsed.body.email === "string" ? parsed.body.email : "",
    reason: typeof parsed.body.reason === "string" ? parsed.body.reason : "",
    message: typeof parsed.body.message === "string" ? parsed.body.message : "",
  });
  if (!validated.ok) {
    return jsonError("Please check the highlighted fields.", 400, { fieldErrors: validated.errors });
  }
  const msg = validated.value;

  const byEmail = await supportRateLimiter.limit(`email:${msg.email.toLowerCase()}`);
  if (!byEmail.success) {
    return byEmail.unavailable ? rateLimitResponse(byEmail, supportRateLimiter) : jsonError(SUPPORT_TOO_MANY, 429);
  }

  const sent = await emailSupportMessage(msg, { id: auth.user.userId, email: auth.user.email }, "app");
  if (!sent) return jsonError(SUPPORT_SEND_FAILED, 502);
  return NextResponse.json({ sent: true });
}
