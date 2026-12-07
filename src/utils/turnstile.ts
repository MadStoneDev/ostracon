import { turnstileDecision } from "@/lib/turnstile-policy";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult = { ok: true } | { ok: false; error: string };

/**
 * Check a Turnstile token on the server. See turnstileDecision for when a
 * request is refused without a token. Server-only (reads the secret).
 */
export async function verifyTurnstile(
  token: string | null | undefined,
  remoteIp?: string | null,
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  const decision = turnstileDecision({
    token,
    secretConfigured: !!secret,
    production: process.env.NODE_ENV === "production",
  });

  if (decision.action === "skip") return { ok: true };
  if (decision.action === "refuse") {
    if (decision.reason === "not-configured") {
      console.error("[turnstile] TURNSTILE_SECRET_KEY is not set; refusing");
      return {
        ok: false,
        error: "We can't verify requests right now. Please try again later.",
      };
    }
    return {
      ok: false,
      error: "Please complete the verification check and try again.",
    };
  }

  try {
    const body = new URLSearchParams({ secret: secret!, response: token! });
    if (remoteIp) body.set("remoteip", remoteIp);
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success?: boolean };
    if (data.success === true) return { ok: true };
    return { ok: false, error: "Bot verification failed. Please try again." };
  } catch (error) {
    console.error("[turnstile] siteverify failed:", error);
    return {
      ok: false,
      error: "We couldn't verify you right now. Please try again.",
    };
  }
}

/** The client's IP from the proxy headers (Cloudflare first), if any. */
export function clientIpFrom(headers: Headers): string | null {
  const cf = headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim() || null;
  return headers.get("x-real-ip")?.trim() || null;
}
