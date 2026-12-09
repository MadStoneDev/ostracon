import { createAdminClient } from "@/utils/supabase/admin";
import { moderateText } from "@/utils/text-moderation";
import { checkDisplayName } from "@ostracon/shared/display-name";

/**
 * Set (or clear) a user's display name: tidied, checked with the text
 * moderation (anything it would flag or mark NSFW is refused: a name shows
 * everywhere), then written with the service role, since users can't write
 * it themselves (migration 011). Server only.
 */
export async function saveDisplayName(
  userId: string,
  raw: unknown,
): Promise<{ success: true; value: string | null } | { success: false; error: string }> {
  const checked = checkDisplayName(raw);
  if (!checked.ok) return { success: false, error: checked.error };
  if (checked.value) {
    const mod = moderateText(checked.value);
    if (mod.flagged || mod.nsfw) {
      return { success: false, error: "That display name can't be used" };
    }
  }
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ display_name: checked.value })
    .eq("id", userId);
  if (error) {
    console.error("[display-name] update failed:", error);
    return { success: false, error: "Couldn't save your display name" };
  }
  return { success: true, value: checked.value };
}
