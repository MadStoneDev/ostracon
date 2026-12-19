"use server";

import { revalidatePath } from "next/cache";
import { actionWriter } from "@/lib/server/action-auth";
import { saveNsfwOptIn } from "@/lib/server/nsfw-opt-in";

/**
 * The NSFW opt-in from the website's Settings. The rules are
 * saveNsfwOptIn's, the same as the app's PUT /api/me/nsfw.
 */
export async function setNsfwOptIn(
  on: boolean,
): Promise<{ success: boolean; error?: string }> {
  if (typeof on !== "boolean") return { success: false, error: "Invalid value" };
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };

  const result = await saveNsfwOptIn(caller.ctx.userId, on);
  if (!result.success) return { success: false, error: result.error };

  revalidatePath("/settings");
  revalidatePath("/explore");
  return { success: true };
}
