import { NextResponse } from "next/server";
import { requestWriteContext, type WriteContext } from "@/lib/server/write-auth";

/**
 * Helpers for the JSON write API (docs/api.md). Server only.
 */

export function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

/**
 * The caller, or a 401 response. Bearer token (native apps) or the session
 * cookie (web).
 */
export async function apiCaller(
  request: Request,
): Promise<{ ctx: WriteContext } | { response: NextResponse }> {
  const ctx = await requestWriteContext(request);
  if (!ctx) return { response: jsonError("Not authenticated", 401) };
  return { ctx };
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
