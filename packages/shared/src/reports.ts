/**
 * Reasons for reporting a post (apps/web/src/components/ui/flag-form.tsx), checked
 * again by flagFragment. Import-free for `node --test`.
 */
export const POST_FLAG_REASONS = [
  {
    value: "worried",
    label: "I'm worried about this person",
    hint: "They may be at risk of hurting themselves. Staff look at these first.",
  },
  { value: "nsfw", label: "NOT marked as NSFW but should be" },
  { value: "violence", label: "Incites violence or harm" },
  { value: "harassment", label: "Harassment or bullying" },
  {
    value: "personal_info",
    label: "Personal information sharing",
    hint: "We see what you're reporting. No need to repeat it.",
  },
  { value: "impersonation", label: "Impersonation or fake account" },
  { value: "self_harm", label: "Self-harm or suicide content" },
  { value: "illegal_content", label: "Illegal activities or substances" },
  { value: "spam", label: "Spam", hint: "We see what you're reporting. No need to repeat it." },
] as const;

export type PostFlagReason = (typeof POST_FLAG_REASONS)[number]["value"];

/** Reasons that put the post at the top of /admin/reports. */
export const TOP_PRIORITY_FLAG_REASONS: readonly PostFlagReason[] = [
  "worried",
  "self_harm",
];

/**
 * Reasons where the report points at the content and needs no detail
 * (F.31): spam and personal information speak for themselves, and the
 * reporter shouldn't have to repeat someone's details to report them.
 */
export const NO_DETAIL_FLAG_REASONS: readonly PostFlagReason[] = ["spam", "personal_info"];

/**
 * Words of detail required per reason. Someone worried about a person
 * shouldn't have to write an essay first; nor should someone reporting
 * spam or personal information.
 */
export const DEFAULT_MIN_DETAIL_WORDS = 15;
export function minDetailWords(reason: string): number {
  if (isTopPriorityFlagReason(reason)) return 0;
  if ((NO_DETAIL_FLAG_REASONS as readonly string[]).includes(reason)) return 0;
  return DEFAULT_MIN_DETAIL_WORDS;
}

export const MAX_FLAG_DETAILS_LENGTH = 2000;

export function isPostFlagReason(value: unknown): value is PostFlagReason {
  return (
    typeof value === "string" &&
    POST_FLAG_REASONS.some((reason) => reason.value === value)
  );
}

export function isTopPriorityFlagReason(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (TOP_PRIORITY_FLAG_REASONS as readonly string[]).includes(value)
  );
}

export function postFlagReasonLabel(value: string): string {
  return POST_FLAG_REASONS.find((reason) => reason.value === value)?.label ?? value;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
