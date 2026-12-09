"use server";

import { revalidatePath } from "next/cache";
import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { block, unblock } from "@/lib/server/relationships";

/**
 * Block and unblock (src/lib/server/relationships.ts; the JSON routes
 * PUT/DELETE /api/users/:id/block run the same code).
 */

type ActionResult = {
  success: boolean;
  error?: string;
};

export async function blockUser(
  targetUserId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await block(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}

export async function unblockUser(
  targetUserId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const result = await unblock(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}
