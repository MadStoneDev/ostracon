import { rpcAs } from "@/lib/server/act-as";
import { after } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import {
  MAX_REPORT_DETAILS_LENGTH,
  isMessageReportReason,
} from "@ostracon/shared/message-rules";
import { pushStaffPriorityReport } from "@/lib/push/events";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Report one message to the site moderators. The database copies the message
 * into the report (report_message, a security definer function that checks
 * the caller is a participant and not the sender), so it survives the
 * message or conversation being deleted. Server only.
 */
export async function reportMessageAs(
  ctx: WriteContext,
  messageId: string,
  reason: string,
  details?: string | null,
): Promise<{ success: true } | WriteFailure> {
  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) {
    return failure("Message not found", 404);
  }
  if (!isMessageReportReason(reason)) return failure("Choose a reason", 400);
  const trimmed = (details ?? "").trim();
  if (trimmed.length > MAX_REPORT_DETAILS_LENGTH) {
    return failure(`Details must be ${MAX_REPORT_DETAILS_LENGTH} characters or less`, 400);
  }

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const { error } = await rpcAs(ctx.userId, "report_message", {
    p_message_id: messageId,
    p_reason: reason,
    p_details: trimmed || null,
  });
  if (error) {
    if (error.code === "23505") return failure("You've already reported this message", 409);
    if (error.code === "P0002") return failure("Message not found", 404);
    if (error.code === "42501") return failure("You can't report this message", 403);
    console.error("Error reporting message:", error);
    return failure("Failed to report message", 500);
  }

  if (reason === "self_harm") {
    after(() =>
      pushStaffPriorityReport({
        title: "Message reported as self-harm",
        body: "Top priority. Open /admin/reports.",
        dedupeKey: `dmreport:${messageId}`,
      }),
    );
  }
  return { success: true };
}
