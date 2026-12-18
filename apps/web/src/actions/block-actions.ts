"use server";

import { revalidatePath } from "next/cache";
import { actionWriter } from "@/lib/server/action-auth";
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
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;

  const result = await block(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}

export async function unblockUser(
  targetUserId: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;
  const result = await unblock(ctx, targetUserId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/");
  return { success: true };
}
