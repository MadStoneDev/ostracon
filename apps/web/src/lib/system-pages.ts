/**
 * Wording for the system pages (System). For `node --test`; the help lines come from @ostracon/shared.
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

/** Help lines for people under 21 (Australia), shared with the app. */
export { YOUNG_PEOPLE_HELP_LINES } from "@ostracon/shared/crisis-resources";
