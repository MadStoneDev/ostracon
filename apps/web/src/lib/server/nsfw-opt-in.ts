import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { isAgeVerifiedAdult } from "@ostracon/shared/age";

/**
 * The NSFW opt-in (profile_private.show_nsfw, migration 007), for the
 * website's Settings and, since F.37, the app's (PUT /api/me/nsfw). Turning
 * it on needs a stored date of birth of 21 or over; turning it off is always
 * allowed. The database refuses it from users directly, and hides NSFW posts
 * from anyone without it. Callers check who is asking and the rate limit.
 * Server only.
 */
export async function saveNsfwOptIn(userId: string, on: unknown): Promise<{ success: true; showNsfw: boolean } | WriteFailure> {
  if (typeof on !== "boolean") return failure("showNsfw must be true or false", 400);

  const admin = createAdminClient();
  if (on) {
    const { data: priv, error } = await admin
      .from("profile_private")
      .select("date_of_birth")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("[settings] nsfw opt-in, date of birth:", error);
      return failure("Couldn't save that. Try again.", 500);
    }
    if (!priv?.date_of_birth) return failure("Set your date of birth first", 403);
    if (!isAgeVerifiedAdult(priv.date_of_birth)) return failure("You need to be an adult to see NSFW posts", 403);
  }

  const { error } = await admin
    .from("profile_private")
    .upsert({ user_id: userId, show_nsfw: on, show_nsfw_changed_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) {
    console.error("[settings] nsfw opt-in:", error);
    return failure("Couldn't save that. Try again.", 500);
  }
  return { success: true, showNsfw: on };
}
