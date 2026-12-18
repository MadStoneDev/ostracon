"use server";

import { revalidatePath } from "next/cache";
import { actionWriter } from "@/lib/server/action-auth";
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
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;

  const result = await follow(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}

export async function unfollowUser(
  targetUserId: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;
  const result = await unfollow(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}
