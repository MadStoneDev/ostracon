"use server";

import { rpcAs } from "@/lib/server/act-as";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { PRIVACY_VERSION, TERMS_VERSION, safeNextPath } from "@ostracon/shared/legal";

/**
 * Record that the signed-in user accepts the current Terms of Service and
 * Privacy Policy, then send them on to `next`. The database stamps the time
 * (accept_terms, migration 004).
 */
export async function acceptCurrentTerms(input: {
  accepted: boolean;
  next?: string | null;
}): Promise<{ success: false; error: string }> {
  if (input?.accepted !== true) {
    return {
      success: false,
      error: "Please tick the box to accept the Terms and Privacy Policy.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { error } = await rpcAs(user.id, "accept_terms", {
    p_terms_version: TERMS_VERSION,
    p_privacy_version: PRIVACY_VERSION,
  });

  if (error) {
    if (error.code === "P0002") redirect("/profile/setup");
    console.error("Terms acceptance error:", error);
    return {
      success: false,
      error: "We couldn't save that. Please try again.",
    };
  }

  redirect(safeNextPath(input.next));
}
