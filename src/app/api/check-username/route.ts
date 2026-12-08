import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { isReservedUsername } from "@/utils/validation";
import { likeExactly, usernameFormatProblem } from "@/lib/usernames";

/**
 * Live username availability for profile setup and profile edits:
 * { available, reason?: "invalid" | "reserved" | "taken" }. Signed-in users
 * only (it would otherwise list who is on Ostracon). Your own name counts as
 * available. Case doesn't matter: "Nora" is taken if "nora" is.
 */
export async function GET(request: NextRequest) {
  const noStore = { "Cache-Control": "private, no-store" };
  const username = new URL(request.url).searchParams.get("username") ?? "";

  const problem = usernameFormatProblem(username) ?? (username ? null : "Username is required");
  if (problem) {
    return NextResponse.json({ available: false, reason: "invalid", error: problem }, { status: 400, headers: noStore });
  }
  if (isReservedUsername(username)) {
    return NextResponse.json({ available: false, reason: "reserved" }, { headers: noStore });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Sign in first" }, { status: 401, headers: noStore });
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .ilike("username", likeExactly(username))
      .neq("id", user.id)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Error checking username availability:", error);
      return NextResponse.json({ error: "Failed to check username availability" }, { status: 500, headers: noStore });
    }

    return NextResponse.json(data ? { available: false, reason: "taken" } : { available: true }, { headers: noStore });
  } catch (error) {
    console.error("Unexpected error checking username:", error);
    return NextResponse.json({ error: "An unexpected error occurred" }, { status: 500, headers: noStore });
  }
}
