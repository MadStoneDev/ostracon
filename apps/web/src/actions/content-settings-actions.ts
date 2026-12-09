"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { writeRateLimiter } from "@/utils/rate-limit";
import { isAgeVerifiedAdult } from "@ostracon/shared/age";

/**
 * The NSFW opt-in. Stored server-side (profile_private.show_nsfw, migration
 * 007) and changeable only here: the database refuses it from users
 * directly, so the switch lives in web settings only and the native apps
 * just respect it (the database hides NSFW posts from anyone without it).
 */
export async function setNsfwOptIn(
  on: boolean,
): Promise<{ success: boolean; error?: string }> {
  if (typeof on !== "boolean") return { success: false, error: "Invalid value" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) return { success: false, error: "Too many requests. Please slow down." };

  const admin = createAdminClient();
  if (on) {
    const { data: priv } = await admin
      .from("profile_private")
      .select("date_of_birth")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!priv?.date_of_birth) {
      return { success: false, error: "Set your date of birth first" };
    }
    if (!isAgeVerifiedAdult(priv.date_of_birth)) {
      return { success: false, error: "You need to be an adult to see NSFW posts" };
    }
  }

  const { error } = await admin
    .from("profile_private")
    .upsert(
      { user_id: user.id, show_nsfw: on, show_nsfw_changed_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
  if (error) {
    console.error("[settings] nsfw opt-in:", error);
    return { success: false, error: "Couldn't save that. Try again." };
  }

  revalidatePath("/settings");
  revalidatePath("/explore");
  return { success: true };
}
