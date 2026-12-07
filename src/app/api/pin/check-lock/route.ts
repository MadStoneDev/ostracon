import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { isUserLocked } from "@/utils/redis/pin-lock";

export async function GET() {
  const supabase = await createClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Fails closed: reports locked if Valkey is unreachable
    const isLocked = await isUserLocked(user.id);

    return NextResponse.json({ isLocked });
  } catch (error) {
    console.error("Error checking lock status:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
