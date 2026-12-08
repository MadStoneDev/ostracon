import { apiCaller, callerUser } from "@/lib/server/api";
import { NextResponse } from "next/server";

import { getPinLockState } from "@/utils/redis/pin-lock";

export async function GET(request: Request) {
  try {
    const caller = await apiCaller(request, { allowTermsPending: true });
    if ("response" in caller) return caller.response;
    const { user } = callerUser(caller.ctx);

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
