"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { setSaved } from "@/lib/server/saves";

type ActionResult = {
  success: boolean;
  error?: string;
};

/** Save a post for later (the same code as PUT /api/posts/:id/save). */
export async function saveFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Rate limit
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await setSaved({ userId: user.id, supabase }, fragmentId, true);
  return result.success ? { success: true } : { success: false, error: result.error };
}

/** Take a post out of Saved (the same code as DELETE /api/posts/:id/save). */
export async function unsaveFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  const result = await setSaved({ userId: user.id, supabase }, fragmentId, false);
  return result.success ? { success: true } : { success: false, error: result.error };
}
