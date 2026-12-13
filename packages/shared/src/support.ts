/**
 * Contact form rules, shared by the web form, the server action, the app's
 * Help screen and POST /api/support (F.27). Pure, so
 * `node --test` can run support.test.mjs.
 */

import { USERNAME_CHARACTERS_PROBLEM } from "./usernames.ts";

export const SUPPORT_REASONS = [
  { value: "account", label: "Account Issues" },
  { value: "technical", label: "Technical Problems" },
  { value: "safety", label: "Safety or Wellbeing" },
  { value: "report", label: "Report Content/User" },
  { value: "age", label: "Age Verification" },
  { value: "privacy", label: "Privacy Concerns" },
  { value: "feature", label: "Feature Request" },
  { value: "business", label: "Business Inquiry" },
  { value: "feedback", label: "General Feedback" },
  { value: "other", label: "Other" },
] as const;

export type SupportReason = (typeof SUPPORT_REASONS)[number]["value"];

export const SUPPORT_LIMITS = {
  name: 100,
  username: 30,
  email: 254,
  message: 5000,
  minMessage: 10,
} as const;

export type SupportInput = {
  name: string;
  username?: string;
  email: string;
  reason: string;
  message: string;
};

export type SupportFieldErrors = Partial<Record<keyof SupportInput, string>>;

export type CleanSupportMessage = {
  name: string;
  username: string | null;
  email: string;
  reason: SupportReason;
  reasonLabel: string;
  message: string;
};

const EMAIL_PART = '[^\\s@<>()\\[\\]\\\\,;:"]+';
const EMAIL_RE = new RegExp(`^${EMAIL_PART}@${EMAIL_PART}\\.${EMAIL_PART}$`);
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const LINE_BREAK_RE = /[\r\n\u2028\u2029]+/g;

/** One-line fields: no control characters or line breaks (email headers). */
function oneLine(value: unknown): string {
  return String(value ?? "")
    .replace(LINE_BREAK_RE, " ")
    .replace(CONTROL_RE, "")
    .trim();
}

export function validateSupportMessage(
  input: Partial<SupportInput> | null | undefined,
):
  | { ok: true; value: CleanSupportMessage }
  | { ok: false; errors: SupportFieldErrors } {
  const errors: SupportFieldErrors = {};
  const name = oneLine(input?.name);
  const username = oneLine(input?.username).replace(/^@/, "");
  const email = oneLine(input?.email);
  const reason = oneLine(input?.reason);
  const message = String(input?.message ?? "").replace(CONTROL_RE, "").trim();

  if (!name) errors.name = "Please tell us your name.";
  else if (name.length > SUPPORT_LIMITS.name) {
    errors.name = `Name must be ${SUPPORT_LIMITS.name} characters or less.`;
  }

  if (username && !/^[a-zA-Z0-9_]{1,30}$/.test(username)) {
    errors.username = USERNAME_CHARACTERS_PROBLEM;
  }

  if (!email) errors.email = "Please enter your email address.";
  else if (email.length > SUPPORT_LIMITS.email || !EMAIL_RE.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  const reasonEntry = SUPPORT_REASONS.find((r) => r.value === reason);
  if (!reasonEntry) errors.reason = "Please choose a reason.";

  if (message.length < SUPPORT_LIMITS.minMessage) {
    errors.message = "Please tell us a little more.";
  } else if (message.length > SUPPORT_LIMITS.message) {
    errors.message = `Messages must be ${SUPPORT_LIMITS.message} characters or less.`;
  }

  if (Object.keys(errors).length > 0 || !reasonEntry) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      name,
      username: username || null,
      email,
      reason: reasonEntry.value,
      reasonLabel: reasonEntry.label,
      message,
    },
  };
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
