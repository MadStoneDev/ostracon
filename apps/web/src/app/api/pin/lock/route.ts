import { apiCaller, callerUser } from "@/lib/server/api";
import { NextResponse } from "next/server";

import { pinRateLimiter } from "@/utils/rate-limit";
import { lockUserAccount, userHasPin } from "@/utils/redis/pin-lock";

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
