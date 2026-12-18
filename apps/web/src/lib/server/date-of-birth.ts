import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { DATE_OF_BIRTH_COPY, checkDateOfBirth } from "@ostracon/shared/age";

/**
 * Set your date of birth if it's missing (Settings on the web and in the
 * app, F.27). Once set it can't be changed, and nobody under 21 can set
 * one. Writes the caller's own row with the service role (migration 034).
 * Callers check the account and the rate limit. Server only.
 */
export async function setDateOfBirth(
  ctx: Pick<WriteContext, "userId" | "supabase">,
  raw: unknown,
): Promise<{ success: true; dateOfBirth: string } | WriteFailure> {
  const checked = checkDateOfBirth(raw);
  if (!checked.ok) return failure(checked.error, 400);

  const { data: current, error: readError } = await ctx.supabase
    .from("profile_private")
    .select("date_of_birth")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (readError) {
    console.error("[date-of-birth] read failed:", readError);
    return failure("Something went wrong. Please try again.", 500);
  }
  const existing = (current as { date_of_birth?: string | null } | null)?.date_of_birth ?? null;
  if (existing) {
    // The same date again is fine (a retry); anything else is a change.
    if (existing.slice(0, 10) === checked.value) return { success: true, dateOfBirth: existing.slice(0, 10) };
    return failure(DATE_OF_BIRTH_COPY.alreadySet, 409);
  }

  // Only while it's still empty, so two at once can't both set it. (The 21
  // and over check is checkDateOfBirth's, above.)
  const admin = createAdminClient();
  const { data: updated, error: updateError } = await admin
    .from("profile_private")
    .update({ date_of_birth: checked.value })
    .eq("user_id", ctx.userId)
    .is("date_of_birth", null)
    .select("user_id");
  let error = updateError;
  if (!error && !updated?.length) {
    if (current) return failure(DATE_OF_BIRTH_COPY.alreadySet, 409);
    ({ error } = await admin
      .from("profile_private")
      .insert({ user_id: ctx.userId, date_of_birth: checked.value }));
  }
  if (error) {
    if (error.code === "23514") return failure(DATE_OF_BIRTH_COPY.tooYoung, 400);
    console.error("[date-of-birth] save failed:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
  return { success: true, dateOfBirth: checked.value };
}
