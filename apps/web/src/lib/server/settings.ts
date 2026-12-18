import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { refusedSettingKeys } from "@ostracon/shared/settings-server-only";

/**
 * Saving your settings (profile_private.settings): PUT /api/me/settings, for
 * the web and the app. The whole object is replaced. Keys only Ostracon may
 * set (packages/shared/src/settings-server-only.ts) can stay as they are or
 * go, never be added or changed. Callers check who is asking and the rate
 * limit. Server only.
 */

export const MAX_SETTINGS_BYTES = 32 * 1024;

export async function saveSettings(
  userId: string,
  raw: unknown,
): Promise<{ success: true; settings: Record<string, unknown> } | WriteFailure> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return failure("settings must be an object", 400);
  const settings = raw as Record<string, unknown>;
  if (Buffer.byteLength(JSON.stringify(settings)) > MAX_SETTINGS_BYTES) return failure("settings is too large", 413);

  const admin = createAdminClient();
  const { data, error: readError } = await admin
    .from("profile_private")
    .select("settings")
    .eq("user_id", userId)
    .maybeSingle();
  if (readError) {
    console.error("[settings] read:", readError);
    return failure("Couldn't save your settings", 500);
  }
  const stored = (data as { settings?: Record<string, unknown> | null } | null)?.settings ?? {};
  const refused = refusedSettingKeys(settings, stored);
  if (refused.length) return failure(`These settings can't be changed here: ${refused.join(", ")}`, 403);

  const { error } = await admin
    .from("profile_private")
    .upsert({ user_id: userId, settings }, { onConflict: "user_id" });
  if (error) {
    console.error("[settings] save:", error);
    return failure("Couldn't save your settings", 500);
  }
  return { success: true, settings };
}
