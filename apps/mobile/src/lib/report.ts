/**
 * What a report needs, by type (api.md › Reports). Pure.
 */
import { MESSAGE_REPORT_REASONS } from "@ostracon/shared/message-rules";
import { PROFILE_PHOTO_REPORT_REASONS } from "@ostracon/shared/profile-photos";
import { MAX_FLAG_DETAILS_LENGTH, POST_FLAG_REASONS, countWords, isTopPriorityFlagReason, minDetailWords } from "@ostracon/shared/reports";

export type ReportType = "post" | "comment" | "user" | "message" | "image" | "community" | "photo";

export const REPORT_TYPES: readonly ReportType[] = ["post", "comment", "user", "message", "image", "community", "photo"];

export function isReportType(value: unknown): value is ReportType {
  return typeof value === "string" && (REPORT_TYPES as readonly string[]).includes(value);
}

export type ReasonOption = { value: string; label: string; hint?: string };

/** Fixed reasons to pick from, or null for free text (users, images, communities). */
export function reasonsFor(type: ReportType): ReasonOption[] | null {
  if (type === "post" || type === "comment") return POST_FLAG_REASONS.map((r) => ({ ...r }));
  if (type === "message") return MESSAGE_REPORT_REASONS.map((r) => ({ ...r }));
  // A profile photo (F.25): the photo reasons, any of them goes to the admin queue.
  if (type === "photo") return PROFILE_PHOTO_REPORT_REASONS.map((r) => ({ ...r }));
  return null;
}

export function reportTitle(type: ReportType, label?: string | null): string {
  switch (type) {
    case "post":
      return "Report this post";
    case "comment":
      return "Report this comment";
    case "message":
      return "Report this message";
    case "user":
      return label ? `Report ${label}` : "Report this person";
    case "community":
      return label ? `Report ${label}` : "Report this community";
    case "image":
      return "Report this image";
    case "photo":
      return label ? `Report ${label}` : "Report this photo";
  }
}

export const MAX_FREE_REASON = 300;

/** Is the form complete? Returns the problem to show, or null. */
export function reportProblem(type: ReportType, reason: string, details: string): string | null {
  const fixed = reasonsFor(type);
  if (fixed) {
    if (!fixed.some((r) => r.value === reason)) return "Pick a reason.";
    if (type === "post" || type === "comment") {
      const min = minDetailWords(reason);
      if (countWords(details) < min) return `Tell us a bit more: at least ${min} words.`;
    }
    if (details.length > MAX_FLAG_DETAILS_LENGTH) return `Keep the details under ${MAX_FLAG_DETAILS_LENGTH} characters.`;
    return null;
  }
  if (!reason.trim()) return "Tell us what's wrong.";
  if (reason.length > MAX_FREE_REASON) return `Keep it under ${MAX_FREE_REASON} characters.`;
  return null;
}

/** The body for POST /api/reports. */
export function reportBody(type: ReportType, targetId: string, reason: string, details: string) {
  const body: Record<string, string> = { type, targetId, reason: reasonsFor(type) ? reason : reason.trim() };
  if (details.trim()) body.details = details.trim();
  return body;
}

/** "worried" and "self_harm" reports: show the reporter the crisis panel. */
export function reportShowsCrisis(type: ReportType, reason: string): boolean {
  return (type === "post" || type === "comment" || type === "message") && (isTopPriorityFlagReason(reason) || reason === "self_harm");
}
