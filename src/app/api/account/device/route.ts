import { NextResponse } from "next/server";

import { apiCaller, jsonError, readJsonBody } from "@/lib/server/api";
import { recordDevice } from "@/lib/server/accounts";
import { isDeviceId } from "@/lib/accounts/vault";
import { recordAppSession } from "@/lib/server/app-sessions";

/**
 * POST /api/account/device { deviceId }: the native apps report their
 * install's device id after each sign-in and account switch (the web app
 * does this itself with a cookie). Only a keyed hash is stored, for staff
 * (account_devices, migration 012). See docs/api.md "Multiple accounts".
 * Sent straight after sign-in, so it is open before the two-factor step and
 * before the current Terms are accepted: the link is for moderation.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await apiCaller(request, { allowLowAssurance: true, allowTermsPending: true });
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const deviceId = parsed.body.deviceId;
  if (!isDeviceId(deviceId)) {
    return jsonError("deviceId must be 16-128 letters, digits, '-' or '_'", 400);
  }
  await Promise.all([
    recordDevice(caller.ctx.userId, deviceId),
    // Also the apps' session, for APP_NSFW in row-level security (migration 015).
    caller.ctx.via === "bearer"
      ? recordAppSession(caller.ctx.accessToken, caller.ctx.userId, request, true)
      : Promise.resolve(),
  ]);
  return NextResponse.json({ recorded: true });
}
