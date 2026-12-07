/**
 * Whether a request should be checked with Turnstile, refused, or let
 * through. Pure, so `node --test` can cover it.
 *
 * In production a request without a token is refused, and so is every
 * request when the secret isn't configured (fail closed). Outside production,
 * a missing token or secret skips the check so local development works
 * without Cloudflare keys.
 */
export type TurnstileDecision =
  | { action: "verify" }
  | { action: "skip" }
  | { action: "refuse"; reason: "missing-token" | "not-configured" };

export function turnstileDecision(opts: {
  token: string | null | undefined;
  secretConfigured: boolean;
  production: boolean;
}): TurnstileDecision {
  const hasToken = typeof opts.token === "string" && opts.token.trim() !== "";
  if (opts.production) {
    if (!opts.secretConfigured) return { action: "refuse", reason: "not-configured" };
    if (!hasToken) return { action: "refuse", reason: "missing-token" };
    return { action: "verify" };
  }
  if (!opts.secretConfigured || !hasToken) return { action: "skip" };
  return { action: "verify" };
}
