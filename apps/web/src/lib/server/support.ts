import { getResend } from "@/lib/resend";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { escapeHtml, type CleanSupportMessage } from "@ostracon/shared/support";

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "Ostracon <noreply@ostracon.app>";

/** What to tell the sender when sending fails (the action and POST /api/support). */
export const SUPPORT_SEND_FAILED = `We couldn't send your message. Please try again, or email ${SUPPORT_EMAIL}.`;

/** What to tell the sender when they've hit the support rate limit. */
export const SUPPORT_TOO_MANY =
  "You've sent a few messages already. Please wait a few minutes, or email " + `${SUPPORT_EMAIL} directly.`;

/**
 * Email a checked contact message to support@ostracon.app, Reply-To the
 * sender, so a reply from the Chatwoot inbox goes straight to them. Shared
 * by the web's contact form (src/actions/support-actions.ts) and the app's
 * Help screen (POST /api/support). `account` is the signed-in sender, so
 * staff can find them. Callers check Turnstile or the session, and the
 * rate limit. Server only.
 */
export async function emailSupportMessage(
  msg: CleanSupportMessage,
  account: { id: string; email: string | null } | null,
  via: "web" | "app" = "web",
): Promise<boolean> {
  const rows: [string, string][] = [
    ["Name", msg.name],
    ["Email", msg.email],
    ["Username", msg.username ? `@${msg.username}` : "(not given)"],
    ["Reason", msg.reasonLabel],
    ["Signed in as", account ? `${account.id}${account.email ? ` (${account.email})` : ""}` : "not signed in"],
    ["Sent from", via === "app" ? "the app" : "the website"],
  ];

  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n") + `\n\n${msg.message}\n`;
  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 600px;">
      <table style="border-collapse: collapse; margin-bottom: 16px;">
        ${rows
          .map(
            ([k, v]) =>
              `<tr><td style="padding: 2px 12px 2px 0; color: #666;">${escapeHtml(k)}</td><td style="padding: 2px 0;">${escapeHtml(v)}</td></tr>`,
          )
          .join("")}
      </table>
      <div style="white-space: pre-wrap; padding: 12px; background: #f5f5f5; border-radius: 6px;">${escapeHtml(msg.message)}</div>
    </div>`;

  try {
    const { error } = await getResend().emails.send({
      from: FROM_EMAIL,
      to: SUPPORT_EMAIL,
      replyTo: `${msg.name.replace(/["<>]/g, "")} <${msg.email}>`,
      subject: `[Contact] ${msg.reasonLabel}: ${msg.name}`.slice(0, 200),
      text,
      html,
    });
    if (error) {
      console.error("[support] Resend refused the message:", error);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[support] sending failed:", error);
    return false;
  }
}
