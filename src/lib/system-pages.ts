/**
 * Wording for the system pages (System). Import-free for `node --test`.
 */

/** "Friday 12 December, 3:00 pm" in Brisbane time (how the app counts days). */
export function formatEnd(iso: string | null | undefined, timeZone = "Australia/Brisbane"): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("en-AU", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
}

export type RestrictionReason = "suspended" | "banned" | "deactivated";

export function restrictionReason(raw: string | string[] | undefined): RestrictionReason | null {
  const r = Array.isArray(raw) ? raw[0] : raw;
  return r === "suspended" || r === "banned" || r === "deactivated" ? r : null;
}

/** Same-site paths only: a leading "/" but not "//" or "/\\". */
export function safeNext(raw: string | string[] | undefined, fallback = "/explore"): string {
  const next = Array.isArray(raw) ? raw[0] : raw;
  return typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : fallback;
}

/** Help lines for people under 21 (Australia). */
export const YOUNG_PEOPLE_HELP_LINES = [
  { name: "Kids Helpline", detail: "Ages 5 to 25, any time, free", phone: "1800 55 1800", tel: "1800551800", web: "https://kidshelpline.com.au" },
  { name: "headspace", detail: "Ages 12 to 25, online and phone support", phone: "1800 650 890", tel: "1800650890", web: "https://headspace.org.au" },
  { name: "Lifeline", detail: "Crisis support, any time", phone: "13 11 14", tel: "131114", web: "https://www.lifeline.org.au" },
  { name: "Emergency", detail: "If you or someone else is in danger", phone: "000", tel: "000", web: null },
] as const;
