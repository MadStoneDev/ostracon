import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { requestWriteContext, type WriteContext } from "@/lib/server/write-auth";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  acceptedCurrentTerms,
  callerAssuranceDenial,
  callerTermsDenial,
  type CallerGateOptions,
} from "@/lib/server/caller-gate";
import { recordAppSession } from "@/lib/server/app-sessions";

/**
 * Helpers for the JSON write API (docs/api.md). Server only.
 */

export function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

/**
 * The caller, or a 401/403 response. Bearer token (native apps) or the
 * session cookie (web). Applies two-factor and the current Terms
 * (src/lib/server/caller-gate.ts); the write services check the account's
 * status themselves (checkCanWrite). Routes that need the age and setup
 * rules too use apiAuth() (src/lib/server/api-auth.ts).
 */
export async function apiCaller(
  request: Request,
  options: CallerGateOptions = {},
): Promise<{ ctx: WriteContext } | { response: NextResponse }> {
  const ctx = await requestWriteContext(request);
  if (!ctx) return { response: jsonError("Not authenticated", 401) };

  const assurance = callerAssuranceDenial(ctx, options);
  if (assurance) return { response: denial(assurance) };

  if (!options.allowTermsPending) {
    const [accepted, profile] = await Promise.all([
      acceptedCurrentTerms(ctx.userId),
      createAdminClient().from("profiles").select("username").eq("id", ctx.userId).maybeSingle(),
    ]);
    const hasProfile = Boolean((profile.data as { username?: string | null } | null)?.username);
    const terms = callerTermsDenial(accepted, hasProfile, options);
    if (terms) return { response: denial(terms) };
  }
  // Bearer means a native app: note its session for APP_NSFW (once per session).
  if (ctx.via === "bearer") await recordAppSession(ctx.accessToken, ctx.userId, request);
  return { ctx };
}

/**
 * What routes that used the cookie client's getUser() need: the client
 * acting as the caller (RLS applies) and the auth user.
 */
export function callerUser(ctx: WriteContext): { supabase: SupabaseClient; user: User } {
  const user = ctx.user ?? ({ id: ctx.userId, email: ctx.email ?? undefined, app_metadata: {} } as unknown as User);
  return { supabase: ctx.supabase, user };
}

function denial({ status, error, ...extra }: { status: number; error: string; [key: string]: unknown }) {
  return jsonError(error, status, extra);
}

/**
 * The JSON body, or a 400/415 response. A JSON content type is required: a
 * cross-site form can't send one without a CORS preflight, so cookie-signed
 * requests from other sites are refused.
 */
export async function readJsonBody(
  request: Request,
): Promise<{ body: Record<string, unknown> } | { response: NextResponse }> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    return { response: jsonError("Content-Type must be application/json", 415) };
  }
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { response: jsonError("Body must be a JSON object", 400) };
    }
    return { body: body as Record<string, unknown> };
  } catch {
    return { response: jsonError("Body must be valid JSON", 400) };
  }
}

/** Turns a service result into a response. */
export function respond(
  result: { success: true; [key: string]: unknown } | { success: false; error: string; status: number; [key: string]: unknown },
  successStatus = 200,
) {
  if (result.success) {
    const { success: _ok, ...rest } = result;
    void _ok;
    return NextResponse.json(rest, { status: successStatus });
  }
  const { success: _fail, error, status, ...rest } = result;
  void _fail;
  return jsonError(error, status, rest);
}

export function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
