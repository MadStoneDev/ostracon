"use server";

import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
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
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await mute(ctx, targetUserId, duration || undefined);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

export async function unmuteUser(
  targetUserId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const result = await unmute(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}
