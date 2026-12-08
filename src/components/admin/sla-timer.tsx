"use client";

import { useEffect, useState } from "react";
import { IconClock } from "@tabler/icons-react";
import { ageMs, formatTarget, slaLevel } from "@/lib/admin/queue-policy";
import { cn } from "@/lib/utils";

/**
 * Time against the 24-hour target. Amber from 12 hours, coral-ink (urgent)
 * from 20.
 * Updates every minute.
 */
export default function SlaTimer({
  createdAt,
  className = "",
}: {
  createdAt: string | null;
  className?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const age = ageMs(createdAt, now);
  const level = slaLevel(age);
  // Amber is calm (due soon); coral-ink is urgent (past 20 hours). Both
  // pass 4.5:1 in both themes.
  const tone =
    level === "red"
      ? "border border-coral-ink/60 bg-sheet text-coral-ink"
      : level === "amber"
        ? "bg-amber-tint text-amber-ink"
        : "bg-sand text-pencil";

  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-pill px-2.5 text-ui-xs font-semibold tabular-nums",
        tone,
        className,
      )}
      title="Target: dealt with within 24 hours"
      suppressHydrationWarning
    >
      <IconClock size={14} stroke={1.5} aria-hidden="true" />
      <span className="sr-only">{level === "red" ? "Urgent: " : level === "amber" ? "Due soon: " : ""}</span>
      <span suppressHydrationWarning>{formatTarget(age)}</span>
    </span>
  );
}
