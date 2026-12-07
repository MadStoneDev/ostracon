import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { isPinEnabled } from "@/utils/redis/pin-lock";

export async function GET() {
  const supabase = await createClient();
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Read from Supabase, so this keeps working while Valkey is down
    const hasPin = isPinEnabled(user);

    return NextResponse.json({ hasPin });
  } catch (error) {
    console.error("Error checking PIN status:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
