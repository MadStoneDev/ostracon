/**
 * Rules for the admin moderation queue (/admin/reports): what is top
 * priority, the order, and the 24-hour response target. Import-free for
 * `node --test`.
 */

/** Every item should be dealt with inside this. */
export const RESPONSE_TARGET_HOURS = 24;
/** The timer turns amber at 12 hours and red at 20. */
export const AMBER_AT_HOURS = 12;
export const RED_AT_HOURS = 20;

const HOUR_MS = 60 * 60 * 1000;

/** The kinds of item in the queue (also the URL segment of the item view). */
export const QUEUE_KINDS = [
  "auto", // posts_moderation: keyword flags, self-harm, comment reports, quick post reports
  "post", // fragment_flags: post reports from the flag form
  "user", // user_reports
  "profile", // profiles_moderation (older profile reports)
  "message", // message_reports: DM reports and DM keyword flags
  "image", // images_moderation
  "community", // community_reports (migration 011)
  "dm_blocks", // repeat blocked-DM senders (id is the sender)
] as const;

export type QueueKind = (typeof QUEUE_KINDS)[number];

export function isQueueKind(value: unknown): value is QueueKind {
  return typeof value === "string" && (QUEUE_KINDS as readonly string[]).includes(value);
}

/** Reasons that put an item at the top, whatever its kind. */
export const TOP_PRIORITY_REASONS = ["self_harm", "worried"] as const;

/**
 * Top priority: self-harm language, "I'm worried about this person",
 * anything rated critical, and blocked-DM senders with threats.
 */
export function isTopPriority(item: {
  reason?: string | null;
  riskLevel?: string | null;
  threats?: number | null;
}): boolean {
  if (item.reason && (TOP_PRIORITY_REASONS as readonly string[]).includes(item.reason)) {
    return true;
  }
  if (item.riskLevel === "critical") return true;
  return (item.threats ?? 0) > 0;
}

export type SlaLevel = "ok" | "amber" | "red";

/** The current time (a function, so server components can call it). */
export function nowMs(): number {
  return Date.now();
}

export function ageMs(createdAt: string | null | undefined, now: number = Date.now()): number {
  if (!createdAt) return 0;
  const t = new Date(createdAt).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, now - t);
}

/** Amber from 12 hours, red from 20 (and past the 24-hour target). */
export function slaLevel(age: number): SlaLevel {
  if (age >= RED_AT_HOURS * HOUR_MS) return "red";
  if (age >= AMBER_AT_HOURS * HOUR_MS) return "amber";
  return "ok";
}

/** "45m", "3h 12m", "2d 4h". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** Against the 24-hour target: "20h 48m left" or "3h 5m over". */
export function formatTarget(age: number): string {
  const left = RESPONSE_TARGET_HOURS * HOUR_MS - age;
  return left >= 0 ? `${formatDuration(left)} left` : `${formatDuration(-left)} over`;
}

/** Older than the daily-summary threshold (20 hours). */
export function isOverdueForSummary(age: number): boolean {
  return age >= RED_AT_HOURS * HOUR_MS;
}

/** Top priority first, then oldest first. */
export function compareQueueItems(
  a: { top: boolean; createdAt: string | null },
  b: { top: boolean; createdAt: string | null },
): number {
  return (
    Number(b.top) - Number(a.top) ||
    (a.createdAt ?? "").localeCompare(b.createdAt ?? "")
  );
}

/** Suspension lengths offered in the admin (hours; null = until lifted). */
export const SUSPENSION_OPTIONS: readonly { label: string; hours: number | null }[] = [
  { label: "24 hours", hours: 24 },
  { label: "3 days", hours: 72 },
  { label: "7 days", hours: 168 },
  { label: "30 days", hours: 720 },
  { label: "Until lifted", hours: null },
];

export function isSuspensionHours(value: unknown): value is number | null {
  return SUSPENSION_OPTIONS.some((o) => o.hours === value);
}

/** Plain text, clipped, for queue snippets. */
export function clipText(text: string | null | undefined, max = 160): string | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
