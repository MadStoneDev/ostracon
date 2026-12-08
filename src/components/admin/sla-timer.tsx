"use client";

import { useEffect, useState } from "react";
import { IconClock } from "@tabler/icons-react";
import { ageMs, formatTarget, slaLevel } from "@/lib/admin/queue-policy";

/**
 * Time against the 24-hour target. Amber from 12 hours, red from 20.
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
  const tone =
    level === "red"
      ? "bg-rose-600 text-white"
      : level === "amber"
        ? "bg-amber-500 text-dark"
        : "bg-neutral-200 dark:bg-neutral-800 text-dark/80 dark:text-light/80";

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums whitespace-nowrap ${tone} ${className}`}
      title="Target: dealt with within 24 hours"
      suppressHydrationWarning
    >
      <IconClock size={12} />
      <span suppressHydrationWarning>{formatTarget(age)}</span>
    </span>
  );
}
