import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { getPinLockState } from "@/utils/redis/pin-lock";

export async function GET() {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const lockState = await getPinLockState(user);

    if (lockState === "unavailable") {
      return NextResponse.json(
        { error: "Temporarily unavailable, try again shortly" },
        { status: 503, headers: { "Retry-After": "30" } },
      );
    }

    return NextResponse.json({ isLocked: lockState === "locked" });
  } catch (error) {
    console.error("Error checking lock status:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
