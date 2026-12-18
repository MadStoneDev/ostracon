"use server";

import { actionWriter } from "@/lib/server/action-auth";
import { setSaved } from "@/lib/server/saves";

type ActionResult = {
  success: boolean;
  error?: string;
};

/** Save a post for later (the same code as PUT /api/posts/:id/save). */
export async function saveFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const result = await setSaved(caller.ctx, fragmentId, true);
  return result.success ? { success: true } : { success: false, error: result.error };
}

/** Take a post out of Saved (the same code as DELETE /api/posts/:id/save). */
export async function unsaveFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const result = await setSaved(caller.ctx, fragmentId, false);
  return result.success ? { success: true } : { success: false, error: result.error };
}
