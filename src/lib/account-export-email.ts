/**
 * The "your data export is ready" email (GET /api/account/export?format=email).
 * Import-free for `node --test`.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const EXPORT_LINK_DAYS = 7;

export function exportEmail(opts: { link: string; siteUrl: string; expiresAt: Date }): {
  subject: string;
  html: string;
  text: string;
} {
  const link = escapeHtml(opts.link);
  const site = escapeHtml(opts.siteUrl);
  const until = opts.expiresAt.toUTCString().replace(/:\d\d GMT$/, " UTC");
  const subject = "Your Ostracon data export";
  const html = `
    <div style="background:#F6F3EE;padding:32px 16px;">
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:440px;margin:0 auto;background:#FDFCFA;border:1px solid #E4DED6;border-radius:18px;padding:32px 24px;color:#1F1D1B;">
        <h1 style="font-family:Georgia,serif;font-weight:500;font-size:26px;margin:0 0 16px;">Your data export</h1>
        <p style="margin:0 0 16px;color:#5E5852;font-size:15px;">Here is everything you've written and set on Ostracon, as one JSON file.</p>
        <a href="${link}" style="display:inline-block;padding:14px 26px;background:#1F1D1B;color:#F6F3EE;text-decoration:none;border-radius:999px;font-weight:600;font-size:15px;">Download your data</a>
        <p style="color:#5E5852;font-size:13px;margin:24px 0 0;">The link works until ${escapeHtml(until)} (${EXPORT_LINK_DAYS} days). Anyone with it can download the file, so don't forward this email. If you didn't ask for this, sign in and check Settings, then contact support.</p>
        <hr style="border:none;border-top:1px solid #E4DED6;margin:24px 0;" />
        <p style="color:#5E5852;font-size:12px;margin:0;"><a href="${site}" style="color:#B4473A;">Ostracon</a> · Put it down somewhere.</p>
      </div>
    </div>`;
  const text = [
    "Your Ostracon data export",
    "",
    "Download your data (one JSON file):",
    opts.link,
    "",
    `The link works until ${until} (${EXPORT_LINK_DAYS} days). Anyone with it can download the file, so don't forward this email.`,
  ].join("\n");
  return { subject, html, text };
}
