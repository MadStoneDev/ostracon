import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { DATE_OF_BIRTH_COPY, checkDateOfBirth } from "@ostracon/shared/age";

/**
 * Set your date of birth if it's missing (Settings on the web and in the
 * app, F.27). Once set it can't be changed: this refuses, and so does the
 * database (guard_profile_private, migration 018), which also refuses anyone
 * under 21. Writes as the caller. Callers apply the rate limit. Server only.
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

  const { error } = current
    ? await ctx.supabase.from("profile_private").update({ date_of_birth: checked.value }).eq("user_id", ctx.userId)
    : await ctx.supabase.from("profile_private").insert({ user_id: ctx.userId, date_of_birth: checked.value });
  if (error) {
    if (error.code === "42501") return failure(DATE_OF_BIRTH_COPY.alreadySet, 409);
    if (error.code === "23514") return failure(DATE_OF_BIRTH_COPY.tooYoung, 400);
    console.error("[date-of-birth] save failed:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
  return { success: true, dateOfBirth: checked.value };
}
