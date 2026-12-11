import { NextResponse } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { addMutedWord, listMutedWords } from "@/lib/server/muted-words";
import { isMuteDuration } from "@ostracon/shared/muted-words";

/**
 * GET /api/muted-words: your muted words in force, newest first.
 * POST /api/muted-words {"phrase", "duration": "forever" | "day" | "week"}:
 * mute a word or phrase. Private to you. See docs/api.md "Muted words".
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request);
  if ("response" in auth) return auth.response;
  try {
    const words = await listMutedWords(auth.user.supabase, auth.user.userId);
    return NextResponse.json({ words }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return jsonError("Couldn't load your muted words", 500);
  }
}

export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { phrase, duration = "forever" } = parsed.body;
  if (typeof phrase !== "string") return jsonError("phrase must be a string", 400);
  if (!isMuteDuration(duration)) return jsonError('duration must be "forever", "day" or "week"', 400);
  return respond(await addMutedWord(auth.user.supabase, auth.user.userId, phrase, duration), 201);
}
