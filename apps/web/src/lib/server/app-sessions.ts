import { createAdminClient } from "@/utils/supabase/admin";
import { appNsfwMode, hidesNsfw, tokenSessionId } from "@/lib/app-nsfw";
import { isAppRequest } from "@/lib/api-access";
import type { WriteContext } from "@/lib/server/write-auth";

/**
 * Which requests come from the native apps, for APP_NSFW (src/lib/app-nsfw.ts).
 *
 * In the API: a Bearer token (the web only ever sends its cookie),
 * `X-Ostracon-Client: ios|android`, or `client=app`.
 *
 * In the database: the apps also read straight from Supabase, so their auth
 * sessions are recorded in app_sessions (migration 015), and APP_NSFW is
 * mirrored to app_settings, for the row-level security policies. Server only.
 */

export function isAppCaller(request: Request, ctx: Pick<WriteContext, "via"> | null, marker?: unknown): boolean {
  return ctx?.via === "bearer" || isAppRequest(request.headers.get("x-ostracon-client"), marker);
}

/** Should this request leave NSFW out whatever the opt-in? */
export function appHidesNsfw(request: Request, ctx: Pick<WriteContext, "via"> | null, marker?: unknown): boolean {
  return hidesNsfw(isAppCaller(request, ctx, marker), appNsfwMode());
}

/** Which app sent the request (X-Ostracon-Client); "app" when it doesn't say. */
export function platformOf(request: Request | null): "ios" | "android" | "app" {
  const h = (request?.headers.get("x-ostracon-client") ?? "").trim().toLowerCase();
  return h === "ios" || h === "android" ? h : "app";
}

let mirroredMode: { mode: string; at: number } | null = null;

/** Copies APP_NSFW to app_settings (at most once a minute per server, unless `force`). */
export async function mirrorAppNsfwSetting(force = false): Promise<void> {
  const mode = appNsfwMode();
  if (!force && mirroredMode && mirroredMode.mode === mode && Date.now() - mirroredMode.at < 60_000) return;
  const { error } = await createAdminClient()
    .from("app_settings")
    .upsert({ key: "app_nsfw", value: mode, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) {
    console.error("[app-sessions] mirroring APP_NSFW failed:", error.message);
    return;
  }
  mirroredMode = { mode, at: Date.now() };
}

/** Sessions this server has already recorded (bounded). */
const seen = new Set<string>();

/**
 * Records the access token's session as an app session (once per server
 * process per session, unless `force`), and mirrors APP_NSFW. Failures are
 * logged: the API's own filtering doesn't depend on it.
 */
export async function recordAppSession(
  accessToken: string | null | undefined,
  userId: string,
  request: Request | null = null,
  force = false,
): Promise<void> {
  const sessionId = tokenSessionId(accessToken);
  if (!sessionId) return;
  if (!force && seen.has(sessionId)) return;
  const now = new Date().toISOString();
  const [{ error }] = await Promise.all([
    createAdminClient()
      .from("app_sessions")
      .upsert(
        { session_id: sessionId, user_id: userId, platform: platformOf(request), last_seen_at: now },
        { onConflict: "session_id" },
      ),
    mirrorAppNsfwSetting(force),
  ]);
  if (error) {
    console.error("[app-sessions] recording failed:", error.message);
    return;
  }
  if (seen.size > 10_000) seen.clear();
  seen.add(sessionId);
}
