/**
 * Appeals (the website's /appeal, the app's Appeals screen; F.28). A person
 * can appeal a staff decision about their account (a user report's
 * resolution) or one of their posts (a flag's resolution), once each,
 * including while suspended or banned. The server checks the same
 * (apps/web/src/lib/server/appeals.ts, GET/POST /api/appeals). Import-free.
 */

export const APPEAL_MIN_LENGTH = 20;
export const APPEAL_MAX_LENGTH = 1000;

/** "flag": a decision on one of your posts; "report": a decision on your account. */
export const APPEAL_TYPES = ["flag", "report"] as const;
export type AppealType = (typeof APPEAL_TYPES)[number];
export function isAppealType(value: unknown): value is AppealType {
  return value === "flag" || value === "report";
}

/** What's wrong with an appeal's reason, or null (counted after trimming). */
export function appealReasonProblem(reason: unknown): string | null {
  const text = typeof reason === "string" ? reason.trim() : "";
  if (text.length < APPEAL_MIN_LENGTH || text.length > APPEAL_MAX_LENGTH) {
    return `Reason must be between ${APPEAL_MIN_LENGTH} and ${APPEAL_MAX_LENGTH} characters`;
  }
  return null;
}

/** One decision you can appeal (GET /api/appeals). */
export type AppealDecision = {
  type: AppealType;
  /** The resolution's id (POST /api/appeals/:type/:id). */
  id: string;
  label: string;
  detail: string;
  /** "resolved": open to appeal; "appealed": already appealed. */
  status: "resolved" | "appealed";
  resolvedAt: string | null;
};

/** One decision with your appeal, if any (GET /api/appeals/:type/:id). */
export type AppealDetail = {
  type: AppealType;
  id: string;
  context: string;
  decision: string;
  resolvedAt: string | null;
  appeal: { status: string; createdAt: string | null } | null;
};

export function decisionLabel(type: AppealType, postTitle?: string | null): string {
  return type === "report" ? "Decision on your account" : `Decision on your post "${postTitle || "Untitled post"}"`;
}

export function decisionContext(type: AppealType, postTitle?: string | null): string {
  return type === "report" ? "User report resolution" : `Content flag on: "${postTitle || "Untitled post"}"`;
}

/** Newest first. */
export function sortDecisions(rows: AppealDecision[]): AppealDecision[] {
  return [...rows].sort((a, b) => (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? ""));
}

export function decisionStatusLabel(status: AppealDecision["status"]): string {
  return status === "appealed" ? "Appeal submitted" : "Open to appeal";
}

export function appealStatusLabel(status: string): string {
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Not changed";
  return "Waiting for review";
}

export const APPEAL_TEXT = {
  title: "Appeals",
  intro: "Decisions about your account and posts that you can appeal.",
  restrictedIntro: (status: string) =>
    `Your account is ${status}. You can appeal a decision below. If your account was ${status} without a decision listed here, or you want to explain anything else, contact support and we'll review it.`,
  none: "No decisions to appeal.",
  submitTitle: "Submit appeal",
  decisionHeading: "Resolution details",
  reasonLabel: "Reason for appeal",
  reasonPlaceholder: `Explain why you believe this decision should be reconsidered (${APPEAL_MIN_LENGTH}–${APPEAL_MAX_LENGTH} characters)…`,
  counter: (n: number) => `${n}/${APPEAL_MAX_LENGTH} characters (minimum ${APPEAL_MIN_LENGTH})`,
  submit: "Submit appeal",
  submitted: "Appeal submitted. Staff will review it.",
  already: "Appeal already submitted",
  duplicate: "You have already submitted an appeal for this resolution",
  contactSupport: "Contact support",
} as const;
