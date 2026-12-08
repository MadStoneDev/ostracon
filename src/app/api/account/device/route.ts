import { NextResponse } from "next/server";

import { apiCaller, jsonError, readJsonBody } from "@/lib/server/api";
import { recordDevice } from "@/lib/server/accounts";
import { isDeviceId } from "@/lib/accounts/vault";

/**
 * POST /api/account/device { deviceId }: the native apps report their
 * install's device id after each sign-in and account switch (the web app
 * does this itself with a cookie). Only a keyed hash is stored, for staff
 * (account_devices, migration 012). See docs/api.md "Multiple accounts".
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const deviceId = parsed.body.deviceId;
  if (!isDeviceId(deviceId)) {
    return jsonError("deviceId must be 16-128 letters, digits, '-' or '_'", 400);
  }
  await recordDevice(caller.ctx.userId, deviceId);
  return NextResponse.json({ recorded: true });
}
