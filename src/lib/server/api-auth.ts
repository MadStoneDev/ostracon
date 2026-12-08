import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import type { RateLimiter, RateLimitResult } from "@/utils/rate-limit";
import { requestWriteContext } from "@/lib/server/write-auth";
import { apiAccessDenial, type ApiAccessOptions, type ApiAccessProfile } from "@/lib/api-access";
import { jsonError } from "@/lib/server/api";

/**
 * The one gate for JSON routes the web and the native apps share. It takes
 * the web's session cookie or `Authorization: Bearer <Supabase access
 * token>`, and applies the same rules either way (src/lib/api-access.ts):
 * 21 and over, a set-up profile, suspended, banned and deactivated accounts
 * refused, and a Valkey rate limit that fails closed. Server only.
 */

export type ApiUser = {
  userId: string;
  /** Acts as the user: reads and writes through it obey RLS. */
  supabase: SupabaseClient;
  via: "bearer" | "cookie";
  email: string | null;
  /** null before profile setup. */
  profile: (ApiAccessProfile & Record<string, unknown>) | null;
  dateOfBirth: string | null;
};

export type ApiAuthOptions = ApiAccessOptions & {
  /** Checked after the account rules, keyed by user id (plus `key`, if given). */
  rateLimit?: RateLimiter;
  rateLimitKey?: string;
};

export type ApiAuthResult = { user: ApiUser } | { response: NextResponse };

/** The response for a refused rate limit: 429, or 503 when Valkey is down. */
export function rateLimitResponse(result: RateLimitResult, limiter?: RateLimiter): NextResponse {
  if (result.unavailable) {
    return jsonError("This is unavailable right now. Please try again in a moment.", 503);
  }
  const response = jsonError("Too many requests. Please slow down.", 429);
  if (limiter) response.headers.set("Retry-After", String(Math.ceil(limiter.windowMs / 1000)));
  return response;
}

export async function apiAuth(request: Request, options: ApiAuthOptions = {}): Promise<ApiAuthResult> {
  const ctx = await requestWriteContext(request);
  if (!ctx) return { response: jsonError("Not authenticated", 401) };

  const admin = createAdminClient();
  const [profileRes, privateRes] = await Promise.all([
    admin.from("profiles").select("*").eq("id", ctx.userId).maybeSingle(),
    admin.from("profile_private").select("date_of_birth").eq("user_id", ctx.userId).maybeSingle(),
  ]);
  if (profileRes.error || privateRes.error) {
    console.error("[api-auth] account lookup failed:", profileRes.error ?? privateRes.error);
    return { response: jsonError("Something went wrong. Please try again.", 500) };
  }

  const raw = profileRes.data as Record<string, unknown> | null;
  const profile = raw
    ? {
        ...raw,
        username: (raw.username as string | null) ?? null,
        account_status: (raw.account_status as string | null) ?? null,
        suspended_until: (raw.suspended_until as string | null) ?? null,
      }
    : null;
  const dateOfBirth = ((privateRes.data as { date_of_birth?: string | null } | null)?.date_of_birth) ?? null;

  const denial = apiAccessDenial(profile, dateOfBirth, options);
  if (denial) {
    const { status, error, ...extra } = denial;
    return { response: jsonError(error, status, extra) };
  }

  if (options.rateLimit) {
    const key = options.rateLimitKey ? `${options.rateLimitKey}:${ctx.userId}` : ctx.userId;
    const result = await options.rateLimit.limit(key);
    if (!result.success) return { response: rateLimitResponse(result, options.rateLimit) };
  }

  return {
    user: {
      userId: ctx.userId,
      supabase: ctx.supabase,
      via: ctx.via ?? "cookie",
      email: ctx.email ?? null,
      profile,
      dateOfBirth,
    },
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
