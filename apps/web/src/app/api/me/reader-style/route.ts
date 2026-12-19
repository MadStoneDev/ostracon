import { NextResponse } from "next/server";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { readerStyleOf, saveReaderStyle } from "@/lib/server/reader-style";

/**
 * GET /api/me/reader-style: { allowed, theme, font }, the default for anyone
 * without Ostracon+. PUT { theme?, font? } changes it (supporters only). See
 * docs/api.md › Ostracon+.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "plus" });
  if ("response" in auth) return auth.response;
  return NextResponse.json(await readerStyleOf(auth.user.userId), { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await saveReaderStyle(auth.user.userId, { theme: parsed.body.theme, font: parsed.body.font }));
}
