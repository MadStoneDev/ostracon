import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { pinRateLimiter } from "@/utils/rate-limit";
import {
  removeUserPin,
  setPinEnabled,
  setUserPin,
} from "@/utils/redis/pin-lock";

export async function POST(request: Request) {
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
    const { pin } = await request.json();

    // Validate PIN - must be 4 digits
    if (!pin || !/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { error: "PIN must be 4 digits" },
        { status: 400 },
      );
    }

    // Store the PIN in Valkey, then record in Supabase that the user has one.
    // If the Supabase write fails, undo the Valkey write so the two agree.
    await setUserPin(userId, pin);
    try {
      await setPinEnabled(userId, true);
    } catch (error) {
      await removeUserPin(userId).catch(() => {});
      throw error;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error setting PIN:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
