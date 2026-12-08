"use server";

import { revalidatePath } from "next/cache";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { acknowledgeWarning } from "@/lib/server/warnings";

/** The warned user dismisses the warning banner ("I understand"). */
export async function acknowledgeMyWarning(
  warningId: string,
): Promise<{ success: boolean; error?: string }> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await acknowledgeWarning(ctx, warningId);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath("/", "layout");
  return { success: true };
}
