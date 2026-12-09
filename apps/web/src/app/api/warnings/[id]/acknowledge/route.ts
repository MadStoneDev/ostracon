import { apiCaller, respond } from "@/lib/server/api";
import { acknowledgeWarning } from "@/lib/server/warnings";

/**
 * POST /api/warnings/:id/acknowledge: the warned user has seen a warning
 * (the rule and the moderator's note). See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await acknowledgeWarning(caller.ctx, id);
  return result.success ? respond({ success: true, acknowledged: true }) : respond(result);
}
