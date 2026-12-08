import { apiCaller, callerUser } from "@/lib/server/api";
import { NextResponse } from "next/server";

import { isPinEnabled } from "@/utils/redis/pin-lock";

export async function GET(request: Request) {
  try {
    const caller = await apiCaller(request, { allowTermsPending: true });
    if ("response" in caller) return caller.response;
    const { user } = callerUser(caller.ctx);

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
