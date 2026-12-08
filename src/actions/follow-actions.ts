"use server";

import { revalidatePath } from "next/cache";
import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { follow, unfollow } from "@/lib/server/relationships";

/**
 * Follow and unfollow (src/lib/server/relationships.ts; the JSON routes
 * PUT/DELETE /api/users/:id/follow run the same code).
 */

type ActionResult = {
  success: boolean;
  error?: string;
};

export async function followUser(
  targetUserId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await follow(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}

export async function unfollowUser(
  targetUserId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const result = await unfollow(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}
