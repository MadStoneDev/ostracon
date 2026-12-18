"use server";

import { actionWriter } from "@/lib/server/action-auth";
import { mute, unmute } from "@/lib/server/relationships";

/**
 * Mute and unmute (src/lib/server/relationships.ts; the JSON routes
 * PUT/DELETE /api/users/:id/mute run the same code).
 */

type ActionResult = {
  success: boolean;
  error?: string;
};

export async function muteUser(
  targetUserId: string,
  duration?: number, // hours, optional
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;

  const result = await mute(ctx, targetUserId, duration || undefined);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

export async function unmuteUser(
  targetUserId: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;
  const result = await unmute(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}
