import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { block, follow, mute, unblock, unfollow, unmute } from "@/lib/server/relationships";

/**
 * PUT/DELETE /api/users/:id/follow|block|mute (docs/api.md). Session cookie
 * or Bearer token, the account rules and the write rate limit
 * (src/lib/server/api-auth.ts), then the same code as the web's actions
 * (src/lib/server/relationships.ts). Both methods are idempotent. Server only.
 */

type Params = { params: Promise<{ id: string }> };

export function relationshipRoute(kind: "follow" | "block" | "mute") {
  async function PUT(request: Request, { params }: Params) {
    const { id } = await params;
    if (!isUuid(id)) return jsonError("User not found", 404);
    const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
    if ("response" in auth) return auth.response;

    if (kind === "follow") return respond(await follow(auth.user, id));
    if (kind === "block") return respond(await block(auth.user, id));

    // Mute: optional { "hours": n } for a timed mute.
    let hours: number | undefined;
    if (request.headers.get("content-type")) {
      const parsed = await readJsonBody(request);
      if ("response" in parsed) return parsed.response;
      const raw = parsed.body.hours;
      if (raw !== undefined && raw !== null) {
        if (typeof raw !== "number") return jsonError("hours must be a number", 400);
        hours = raw;
      }
    }
    return respond(await mute(auth.user, id, hours));
  }

  async function DELETE(request: Request, { params }: Params) {
    const { id } = await params;
    if (!isUuid(id)) return jsonError("User not found", 404);
    const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
    if ("response" in auth) return auth.response;

    if (kind === "follow") return respond(await unfollow(auth.user, id));
    if (kind === "block") return respond(await unblock(auth.user, id));
    return respond(await unmute(auth.user, id));
  }

  return { PUT, DELETE };
}
