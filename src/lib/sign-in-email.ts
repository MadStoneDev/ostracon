/**
 * The sign-in email: the 6-digit code and, in the same email, a link that
 * signs you in on the device you open it on. Import-free for `node --test`.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only 6 digits make a code; anything else is left out of the email. */
export function isSignInCode(code: unknown): code is string {
  return typeof code === "string" && /^\d{6}$/.test(code);
}

export function signInEmail(opts: { code?: string | null; link: string; siteUrl: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const code = isSignInCode(opts.code) ? opts.code : null;
  const link = escapeHtml(opts.link);
  const site = escapeHtml(opts.siteUrl);
  const subject = code ? `${code} is your Ostracon sign-in code` : "Sign in to Ostracon";

  const codeBlock = code
    ? `<p style="margin:0 0 8px;color:#5E5852;font-size:15px;">Enter this code on the sign-in page:</p>
        <div style="font-family:Georgia,serif;font-size:36px;letter-spacing:10px;text-align:center;padding:18px 12px;background:#FDFCFA;border:1px solid #E4DED6;border-radius:16px;color:#1F1D1B;margin:0 0 24px;">${code}</div>
        <p style="margin:0 0 16px;color:#5E5852;font-size:15px;">Or sign in with one tap on this device:</p>`
    : `<p style="margin:0 0 16px;color:#5E5852;font-size:15px;">Tap the button to sign in:</p>`;

  const html = `
    <div style="background:#F6F3EE;padding:32px 16px;">
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:440px;margin:0 auto;background:#FDFCFA;border:1px solid #E4DED6;border-radius:18px;padding:32px 24px;color:#1F1D1B;">
        <h1 style="font-family:Georgia,serif;font-weight:500;font-size:26px;margin:0 0 16px;">Sign in to Ostracon</h1>
        ${codeBlock}
        <a href="${link}" style="display:inline-block;padding:14px 26px;background:#1F1D1B;color:#F6F3EE;text-decoration:none;border-radius:999px;font-weight:600;font-size:15px;">Sign in</a>
        <p style="color:#5E5852;font-size:13px;margin:24px 0 0;">The code and link work once and expire in 1 hour. If you didn't ask to sign in, you can ignore this email: nobody can get in without it.</p>
        <hr style="border:none;border-top:1px solid #E4DED6;margin:24px 0;" />
        <p style="color:#5E5852;font-size:12px;margin:0;"><a href="${site}" style="color:#B4473A;">Ostracon</a> · Put it down somewhere.</p>
      </div>
    </div>`;

  const text = [
    "Sign in to Ostracon",
    "",
    ...(code ? [`Your code: ${code}`, "", "Or sign in with this link:"] : ["Sign in with this link:"]),
    opts.link,
    "",
    "The code and link work once and expire in 1 hour. If you didn't ask to sign in, ignore this email.",
  ].join("\n");

  return { subject, html, text };
}
