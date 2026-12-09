"use server";

import { headers } from "next/headers";
import { getResend } from "@/lib/resend";
import { createClient } from "@/utils/supabase/server";
import { supportRateLimiter } from "@/utils/rate-limit";
import { clientIpFrom, verifyTurnstile } from "@/utils/turnstile";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import {
  escapeHtml,
  validateSupportMessage,
  type SupportFieldErrors,
  type SupportInput,
} from "@/lib/support";

const FROM_EMAIL =
  process.env.RESEND_FROM_EMAIL || "Ostracon <noreply@ostracon.app>";

export type SupportResult =
  | { success: true }
  | { success: false; error: string; fieldErrors?: SupportFieldErrors };

/**
 * Contact form. Checks Turnstile and the "support" rate limit (3 per 10
 * minutes, per IP and per email address), then emails the message to
 * support@ostracon.app with Reply-To set to the sender, so a reply from the
 * Chatwoot inbox goes straight to them.
 */
export async function sendSupportMessage(
  input: SupportInput & { turnstileToken?: string | null },
): Promise<SupportResult> {
  const validated = validateSupportMessage(input);
  if (!validated.ok) {
    return {
      success: false,
      error: "Please check the highlighted fields.",
      fieldErrors: validated.errors,
    };
  }
  const msg = validated.value;

  const requestHeaders = await headers();
  const ip = clientIpFrom(requestHeaders);

  const turnstile = await verifyTurnstile(input?.turnstileToken, ip);
  if (!turnstile.ok) return { success: false, error: turnstile.error };

  const limits = await Promise.all([
    supportRateLimiter.limit(`ip:${ip ?? "unknown"}`),
    supportRateLimiter.limit(`email:${msg.email.toLowerCase()}`),
  ]);
  if (limits.some((l) => !l.success)) {
    return {
      success: false,
      error:
        "You've sent a few messages already. Please wait a few minutes, or email " +
        `${SUPPORT_EMAIL} directly.`,
    };
  }

  // Signed-in sender: include their account id so staff can find them.
  let account: { id: string; email: string | null } | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) account = { id: user.id, email: user.email ?? null };
  } catch {
    // Not signed in, or the session couldn't be read: send without it.
  }

  const rows: [string, string][] = [
    ["Name", msg.name],
    ["Email", msg.email],
    ["Username", msg.username ? `@${msg.username}` : "(not given)"],
    ["Reason", msg.reasonLabel],
    [
      "Signed in as",
      account
        ? `${account.id}${account.email ? ` (${account.email})` : ""}`
        : "not signed in",
    ],
  ];

  const text =
    rows.map(([k, v]) => `${k}: ${v}`).join("\n") + `\n\n${msg.message}\n`;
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
      return {
        success: false,
        error: `We couldn't send your message. Please try again, or email ${SUPPORT_EMAIL}.`,
      };
    }
  } catch (error) {
    console.error("[support] sending failed:", error);
    return {
      success: false,
      error: `We couldn't send your message. Please try again, or email ${SUPPORT_EMAIL}.`,
    };
  }

  return { success: true };
}
