import { apiCaller, readJsonBody, respond, str } from "@/lib/server/api";
import {
  reportComment,
  reportCommunity,
  reportImage,
  reportPost,
  reportProfilePhoto,
  reportUserAccount,
} from "@/lib/server/reports";
import { reportMessageAs } from "@/lib/server/message-reports";

/**
 * POST /api/reports: report a post, comment, user, message, image, profile
 * photo or community.
 * See docs/api.md. Same checks as the web report forms.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const b = parsed.body;
  const ctx = caller.ctx;

  const type = str(b.type);
  const targetId = str(b.targetId) ?? "";
  const reason = str(b.reason) ?? "";
  const details = str(b.details) ?? null;

  const result =
    type === "post"
      ? await reportPost(ctx, targetId, reason, details)
      : type === "comment"
        ? await reportComment(ctx, targetId, reason, details)
        : type === "user"
          ? await reportUserAccount(ctx, targetId, reason, details)
          : type === "message"
            ? await reportMessageAs(ctx, targetId, reason, details)
            : type === "image"
              ? await reportImage(ctx, targetId, reason)
              : type === "community"
                ? await reportCommunity(ctx, targetId, reason, details)
                : type === "photo"
                  ? await reportProfilePhoto(ctx, targetId, reason, details)
                  : ({ success: false, error: "Unknown report type", status: 400 } as const);

  return result.success ? respond({ success: true, reported: true }, 201) : respond(result);
}
