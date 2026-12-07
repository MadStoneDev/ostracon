import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { pinRateLimiter } from "@/utils/rate-limit";
import { lockUserAccount, userHasPin } from "@/utils/redis/pin-lock";

export async function POST() {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { success: rateLimitOk } = await pinRateLimiter.limit(user.id);
    if (!rateLimitOk) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const userId = user.id;

    // Locking without a PIN would leave the account with no way to unlock
    if (!(await userHasPin(userId))) {
      return NextResponse.json({ error: "No PIN set" }, { status: 400 });
    }

    await lockUserAccount(userId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error locking account:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
