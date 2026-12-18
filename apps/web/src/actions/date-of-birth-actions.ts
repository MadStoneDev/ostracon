"use server";

import { actionWriter } from "@/lib/server/action-auth";
import { setDateOfBirth } from "@/lib/server/date-of-birth";

/** Settings › Date of birth: set it once (the same code as PUT /api/me/date-of-birth). */
export async function saveDateOfBirthAction(
  dateOfBirth: string,
): Promise<{ success: true; dateOfBirth: string } | { success: false; error: string }> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const result = await setDateOfBirth(caller.ctx, dateOfBirth);
  if (!result.success) return { success: false, error: result.error };
  return { success: true, dateOfBirth: result.dateOfBirth };
}
