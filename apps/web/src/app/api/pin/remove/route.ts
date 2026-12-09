import { apiCaller, callerUser } from "@/lib/server/api";
import { NextResponse } from "next/server";

import { pinRateLimiter } from "@/utils/rate-limit";
import { removeUserPin, setPinEnabled } from "@/utils/redis/pin-lock";

export async function POST(request: Request) {
  try {
    const caller = await apiCaller(request);
    if ("response" in caller) return caller.response;
    const { user } = callerUser(caller.ctx);

    const { success: rateLimitOk } = await pinRateLimiter.limit(user.id);
    if (!rateLimitOk) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const userId = user.id;

    // Remove the PIN from Valkey first; only then clear the Supabase flag, so
    // a failure never leaves a PIN in place without the flag.
    await removeUserPin(userId);
    await setPinEnabled(userId, false);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error removing PIN:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
