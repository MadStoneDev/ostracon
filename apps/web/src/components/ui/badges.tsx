import * as React from "react";
import { IconRosetteDiscountCheckFilled, IconShieldCheckFilled } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { profileColour } from "@ostracon/shared/profile-colours";

/**
 * Ostracon+ supporter badge: the filled rosette-discount-check in the
 * supporter's profile colour (coral unless they picked another scheme).
 * Shown next to their name everywhere.
 */
export function SupporterBadge({
  colour,
  size = 16,
  className,
}: {
  /** A profile colour scheme id (packages/shared/src/profile-colours.ts). */
  colour?: string | null;
  size?: number;
  className?: string;
}) {
  const scheme = profileColour(colour);
  // The Ink scheme follows the theme's ink, so it stays visible at night.
  const themed = scheme.id === "ink";
  return (
    <span
      role="img"
      aria-label="Ostracon+ supporter"
      title="Ostracon+ supporter"
      className={cn("inline-flex shrink-0 align-[-0.125em]", themed && "text-ink", className)}
      style={themed ? undefined : { color: scheme.main }}
    >
      <IconRosetteDiscountCheckFilled size={size} aria-hidden="true" />
    </span>
  );
}

/**
 * Verified badge (staff and confirmed accounts, never sold): the filled
 * shield-check, always in ink.
 */
export function VerifiedBadge({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label="Verified"
      title="Verified"
      className={cn("inline-flex shrink-0 align-[-0.125em] text-ink", className)}
    >
      <IconShieldCheckFilled size={size} aria-hidden="true" />
    </span>
  );
}
