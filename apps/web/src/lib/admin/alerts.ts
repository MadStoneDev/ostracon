import { createAdminClient } from "@/utils/supabase/admin";
import { getResend } from "@/lib/resend";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { loadQueue } from "@/lib/admin/queue";
import { ageMs, formatDuration, formatTarget, isOverdueForSummary } from "@/lib/admin/queue-policy";

/**
 * Staff alert emails to support@ostracon.app:
 *   - one per top-priority item (alongside the staff push), deduped by the
 *     same key as the push through staff_alerts (migration 006);
 *   - a daily summary when anything has waited more than 20 hours
 *     (/api/cron/moderation-summary).
 * Emails carry titles and links only, never the reported text. Server only;
 * failures are logged, never thrown.
 */

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "Ostracon <noreply@ostracon.app>";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://ostracon.app").replace(/\/+$/, "");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Records the key; false if this alert was already sent. */
async function claimAlert(dedupeKey: string, title: string): Promise<boolean> {
  const { error } = await createAdminClient()
    .from("staff_alerts")
    .insert({ dedupe_key: dedupeKey.slice(0, 300), title: title.slice(0, 300) });
  if (!error) return true;
  if (error.code === "23505") return false;
  // Table missing (migration 006 not run) or another error: still send, so a
  // top-priority item is never silently dropped.
  console.error("[alerts] staff_alerts insert failed:", error);
  return true;
}

async function send(subject: string, text: string, html: string): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) {
    console.error("[alerts] RESEND_API_KEY not set; staff alert email not sent:", subject);
    return false;
  }
  try {
    const { error } = await getResend().emails.send({
      from: FROM_EMAIL,
      to: SUPPORT_EMAIL,
      subject: subject.slice(0, 200),
      text,
      html,
    });
    if (error) {
      console.error("[alerts] Resend refused the email:", error);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[alerts] email failed:", error);
    return false;
  }
}

/** Email support about a top-priority item (once per dedupe key). */
export async function emailStaffPriorityAlert(alert: {
  title: string;
  body?: string;
  dedupeKey: string;
  path?: string;
}): Promise<void> {
  try {
    if (!(await claimAlert(alert.dedupeKey, alert.title))) return;
    const link = `${siteUrl()}${alert.path ?? "/admin/reports"}`;
    const body = alert.body ?? "Top priority.";
    await send(
      `[Top priority] ${alert.title}`,
      `${alert.title}\n\n${body}\n\nOpen: ${link}\n\nTarget: dealt with within 24 hours.`,
      `<div style="font-family: system-ui, sans-serif; line-height: 1.5;">
        <p><strong>${escapeHtml(alert.title)}</strong></p>
        <p>${escapeHtml(body)}</p>
        <p><a href="${link}">Open the queue</a></p>
        <p style="color:#666">Target: dealt with within 24 hours.</p>
      </div>`,
    );
  } catch (error) {
    console.error("[alerts] priority email failed:", error);
  }
}

/**
 * Email a summary of every open item older than 20 hours. Nothing is sent if
 * there are none, and at most one summary goes out per day.
 */
export async function sendOverdueSummary(): Promise<{ overdue: number; sent: boolean }> {
  const items = await loadQueue();
  const now = Date.now();
  const overdue = items.filter((i) => isOverdueForSummary(ageMs(i.createdAt, now)));
  if (overdue.length === 0) return { overdue: 0, sent: false };

  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });
  if (!(await claimAlert(`summary:${day}`, `Daily summary ${day}`))) {
    return { overdue: overdue.length, sent: false };
  }

  const base = siteUrl();
  const lines = overdue.map((i) => {
    const age = ageMs(i.createdAt, now);
    return {
      text: `- ${i.top ? "[TOP] " : ""}${i.title} (${i.label}) · waiting ${formatDuration(age)}, ${formatTarget(age)}\n  ${base}/admin/reports/${i.kind}/${encodeURIComponent(i.id)}`,
      html: `<li>${i.top ? "<strong>[TOP]</strong> " : ""}<a href="${base}/admin/reports/${i.kind}/${encodeURIComponent(i.id)}">${escapeHtml(i.title)}</a> (${escapeHtml(i.label)}) · waiting ${formatDuration(age)}, ${formatTarget(age)}</li>`,
    };
  });
  const subject = `[Moderation] ${overdue.length} item${overdue.length === 1 ? "" : "s"} waiting over 20 hours`;
  const sent = await send(
    subject,
    `${subject}. The target is 24 hours.\n\n${lines.map((l) => l.text).join("\n")}\n\nQueue: ${base}/admin/reports`,
    `<div style="font-family: system-ui, sans-serif; line-height: 1.5;">
      <p><strong>${escapeHtml(subject)}</strong>. The target is 24 hours.</p>
      <ul>${lines.map((l) => l.html).join("")}</ul>
      <p><a href="${base}/admin/reports">Open the queue</a></p>
    </div>`,
  );
  return { overdue: overdue.length, sent };
}
