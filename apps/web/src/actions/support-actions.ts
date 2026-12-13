"use server";

import { headers } from "next/headers";
import { emailSupportMessage, SUPPORT_SEND_FAILED, SUPPORT_TOO_MANY } from "@/lib/server/support";
import { createClient } from "@/utils/supabase/server";
import { supportRateLimiter } from "@/utils/rate-limit";
import { clientIpFrom, verifyTurnstile } from "@/utils/turnstile";
import {
  validateSupportMessage,
  type SupportFieldErrors,
  type SupportInput,
} from "@ostracon/shared/support";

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
      error: SUPPORT_TOO_MANY,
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

  const sent = await emailSupportMessage(msg, account);
  if (!sent) return { success: false, error: SUPPORT_SEND_FAILED };

  return { success: true };
}
