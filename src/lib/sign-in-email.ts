/**
 * The sign-in email: the 6-digit code, shown large, and, in the same email, a
 * link that signs you in on the device you open it on. Requests from the
 * native apps (`forApp`) say to type the code into the app, since the link
 * opens the website, not the app. Import-free for `node --test`.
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

export function signInEmail(opts: {
  code?: string | null;
  link: string;
  siteUrl: string;
  /** Asked for from the Ostracon app (POST /api/auth/otp, client "app"). */
  forApp?: boolean;
}): {
  subject: string;
  html: string;
  text: string;
} {
  const code = isSignInCode(opts.code) ? opts.code : null;
  const link = escapeHtml(opts.link);
  const site = escapeHtml(opts.siteUrl);
  const subject = code ? `${code} is your Ostracon sign-in code` : "Sign in to Ostracon";

  const forApp = !!opts.forApp && !!code;
  const enterWhere = forApp ? "Enter this code in the Ostracon app:" : "Enter this code on the sign-in page:";
  const orLink = forApp
    ? "Or sign in on the website instead (this link opens the website, not the app):"
    : "Or sign in with one tap on this device:";

  const codeBlock = code
    ? `<p style="margin:0 0 8px;color:#5E5852;font-size:15px;">${enterWhere}</p>
        <div style="font-family:Georgia,serif;font-size:40px;font-weight:600;letter-spacing:12px;text-align:center;padding:20px 12px;background:#FDFCFA;border:1px solid #E4DED6;border-radius:16px;color:#1F1D1B;margin:0 0 24px;">${code}</div>
        <p style="margin:0 0 16px;color:#5E5852;font-size:15px;">${orLink}</p>`
    : `<p style="margin:0 0 16px;color:#5E5852;font-size:15px;">Tap the button to sign in:</p>`;

  const html = `
    <div style="background:#F6F3EE;padding:32px 16px;">
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:440px;margin:0 auto;background:#FDFCFA;border:1px solid #E4DED6;border-radius:18px;padding:32px 24px;color:#1F1D1B;">
        <h1 style="font-family:Georgia,serif;font-weight:500;font-size:26px;margin:0 0 16px;">Sign in to Ostracon</h1>
        ${codeBlock}
        <a href="${link}" style="display:inline-block;padding:14px 26px;background:#1F1D1B;color:#F6F3EE;text-decoration:none;border-radius:999px;font-weight:600;font-size:15px;">${forApp ? "Sign in on the website" : "Sign in"}</a>
        <p style="color:#5E5852;font-size:13px;margin:24px 0 0;">The code and link work once and expire in 1 hour. If you didn't ask to sign in, you can ignore this email: nobody can get in without it.</p>
        <hr style="border:none;border-top:1px solid #E4DED6;margin:24px 0;" />
        <p style="color:#5E5852;font-size:12px;margin:0;"><a href="${site}" style="color:#B4473A;">Ostracon</a> · Put it down somewhere.</p>
      </div>
    </div>`;

  const text = [
    "Sign in to Ostracon",
    "",
    ...(code
      ? [
          forApp ? `Your code (enter it in the Ostracon app): ${code}` : `Your code: ${code}`,
          "",
          forApp ? "Or sign in on the website with this link:" : "Or sign in with this link:",
        ]
      : ["Sign in with this link:"]),
    opts.link,
    "",
    "The code and link work once and expire in 1 hour. If you didn't ask to sign in, ignore this email.",
  ].join("\n");

  return { subject, html, text };
}
