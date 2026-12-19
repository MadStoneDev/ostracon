import { NextResponse } from "next/server";
import { appConfigFor } from "@/lib/app-config";
import { platformOf } from "@/lib/server/app-sessions";

/**
 * GET /api/app/config: what the apps need to know before anyone signs in
 * (F.37), by X-Ostracon-Client. Public: nothing here is about a person. Read
 * from the environment on every request, so a change needs no app build. See
 * docs/api.md › App configuration.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return NextResponse.json(appConfigFor(platformOf(request)), {
    headers: { "Cache-Control": "no-store" },
  });
}
