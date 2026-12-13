"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { setDateOfBirth } from "@/lib/server/date-of-birth";

/** Settings › Date of birth: set it once (the same code as PUT /api/me/date-of-birth). */
export async function saveDateOfBirthAction(
  dateOfBirth: string,
): Promise<{ success: true; dateOfBirth: string } | { success: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) return { success: false, error: "Too many requests. Please slow down." };
  const result = await setDateOfBirth({ userId: user.id, supabase }, dateOfBirth);
  if (!result.success) return { success: false, error: result.error };
  return { success: true, dateOfBirth: result.dateOfBirth };
}
