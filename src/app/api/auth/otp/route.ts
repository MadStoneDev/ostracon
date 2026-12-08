import { NextResponse } from "next/server";
import { appOtpEmailLimiter, appOtpIpLimiter, authRateLimiter, type RateLimiter } from "@/utils/rate-limit";
import { clientIpFrom, verifyTurnstile } from "@/utils/turnstile";
import { jsonError, readJsonBody, str } from "@/lib/server/api";
import { rateLimitResponse } from "@/lib/server/api-auth";
import { isAppRequest } from "@/lib/api-access";
import { cleanEmail, hasProfile, sendSignInCode, verifySignInCode } from "@/lib/server/sign-in";
import { completeSignIn } from "@/lib/server/accounts";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";

/**
 * POST /api/auth/otp: email sign-in by 6-digit code (docs/api.md).
 *
 * `{ "email", "client": "web" | "app" }` sends the code;
 * `{ "email", "client", "code" }` checks it. The web must pass Turnstile to
 * send a code; the apps can't run Turnstile, so their requests get strict
 * per-IP and per-email limits instead. A checked code gives the app a
 * Supabase session; on the web it signs the browser in (cookies), as the
 * sign-in page's server actions do.
 */
export async function POST(request: Request) {
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { body } = parsed;

  const forApp = isAppRequest(request.headers.get("x-ostracon-client"), body.client);
  const email = cleanEmail(body.email);
  if (!email) return jsonError("Please enter a valid email address.", 400);

  const ip = clientIpFrom(request.headers);
  const code = str(body.code)?.trim();

  try {
    if (code !== undefined) {
      if (!/^\d{6}$/.test(code)) return jsonError("Enter the 6-digit code from the email.", 400);
      const limited = await firstRefusal([
        ...(forApp ? [[appOtpIpLimiter, ip ?? "unknown"] as const] : []),
        [authRateLimiter, email] as const,
      ]);
      if (limited) return limited;

      const session = await verifySignInCode(email, code);
      if (!session) {
        return jsonError("That code didn't work. Check it, or send a new one.", 400, { code: "invalid_code" });
      }
      const needsSetup = !(await hasProfile(session.user.id));

      if (forApp) {
        return NextResponse.json(
          {
            session: {
              access_token: session.access_token,
              refresh_token: session.refresh_token,
              expires_at: session.expires_at ?? null,
              expires_in: session.expires_in,
              token_type: session.token_type,
            },
            user: { id: session.user.id, email: session.user.email ?? email },
            needsSetup,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }

      const activated = await completeSignIn(session);
      if (!activated.ok) {
        return activated.reason === "too_many"
          ? jsonError(
              `You're signed in to ${MAX_ACCOUNTS} accounts on this browser, the most there can be. Sign out of one to add another.`,
              409,
            )
          : jsonError("We couldn't sign you in. Please try again.", 500);
      }
      return NextResponse.json({ signedIn: true, needsSetup, redirectTo: needsSetup ? "/profile/setup" : "/explore" });
    }

    if (!forApp) {
      const turnstile = await verifyTurnstile(str(body.turnstileToken), ip);
      if (!turnstile.ok) return jsonError(turnstile.error, 403, { code: "turnstile" });
    }
    const limited = await firstRefusal(
      forApp
        ? [
            [appOtpIpLimiter, ip ?? "unknown"],
            [appOtpEmailLimiter, email],
            [authRateLimiter, email],
          ]
        : [[authRateLimiter, email]],
    );
    if (limited) return limited;

    const sent = await sendSignInCode(email, { forApp });
    if (!sent.ok) return jsonError(sent.error, 502);
    return NextResponse.json({ sent: true });
  } catch (error) {
    console.error("[api/auth/otp] failed:", error);
    return jsonError("Something went wrong. Please try again.", 500);
  }
}

/** Runs the limiters in order; the first refusal's response, or null. */
async function firstRefusal(checks: ReadonlyArray<readonly [RateLimiter, string]>) {
  for (const [limiter, key] of checks) {
    const result = await limiter.limit(key);
    if (!result.success) return rateLimitResponse(result, limiter);
  }
  return null;
}
