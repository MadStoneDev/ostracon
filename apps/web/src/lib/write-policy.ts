/**
 * Whether an account may post, comment or message. Import-free for
 * `node --test`. Used by src/lib/server/write-auth.ts.
 */

export type WriterProfile = {
  account_status: string | null;
  suspended_until: string | null;
};

/** A suspension whose end time has passed (the cron lifts it soon). */
export function suspensionHasEnded(
  suspendedUntil: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!suspendedUntil) return false;
  const end = new Date(suspendedUntil);
  return !Number.isNaN(end.getTime()) && end <= now;
}

/** null: may write. Otherwise the message to show. */
export function writeBlockReason(
  profile: WriterProfile | null,
  now: Date = new Date(),
): string | null {
  if (!profile) return "Finish setting up your profile first.";
  switch (profile.account_status ?? "active") {
    case "active":
      return null;
    case "suspended":
      return suspensionHasEnded(profile.suspended_until, now)
        ? null
        : "Your account is suspended.";
    case "banned":
      return "Your account is banned.";
    case "deactivated":
      return "Your account is deactivated.";
    default:
      return "Your account can't post right now.";
  }
}
