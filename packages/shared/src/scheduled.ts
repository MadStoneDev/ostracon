/**
 * The Scheduled list (Drafts, its own section; GET /api/me/scheduled, G.1):
 * everything you have waiting to go up, soonest first. Edit opens the
 * composer; rescheduling and cancelling are PATCH /api/posts/:id. For both
 * apps and `node --test`.
 */

import type { DraftSummary } from "./profile-tabs.ts";

export type ScheduledPost = DraftSummary & {
  scheduledFor: string;
  communityName: string | null;
  /** Send it back as `revision` when you change the time. */
  revision: number;
};

export type ScheduledPage = { scheduled: ScheduledPost[]; nextCursor: string | null; total: number };

export const SCHEDULED_COPY = {
  heading: (n: number) => `Scheduled · ${n}`,
  note: "Only you can see these until they go up.",
  edit: "Edit",
  reschedule: "Change time",
  cancel: "Cancel schedule",
  cancelled: "Moved to your drafts",
  rescheduled: "New time saved",
  /** The job runs every few minutes. */
  due: "Going up soon",
  cancelConfirm: {
    title: "Cancel this schedule?",
    body: "The post goes back to your drafts. Nothing is deleted.",
    confirm: "Move to drafts",
  },
} as const;

/** "Sat 20 Dec, 9:00 am", in the reader's own time; "Going up soon" once it's due. */
export function scheduledTimeLabel(iso: string, now: Date = new Date(), locale?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  if (at <= now) return SCHEDULED_COPY.due;
  return at.toLocaleString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
}
