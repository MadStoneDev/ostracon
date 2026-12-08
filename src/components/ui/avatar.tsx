import * as React from "react";
import Image from "next/image";

import { cn } from "@/lib/utils";

const SIZES = {
  xs: { box: "size-6", text: "text-[11px]", px: 24 },
  sm: { box: "size-8", text: "text-ui-sm", px: 32 },
  md: { box: "size-10", text: "text-ui-lg", px: 40 },
  lg: { box: "size-14", text: "text-title", px: 56 },
  xl: { box: "size-20", text: "text-h1", px: 80 },
  "2xl": { box: "size-28", text: "text-display", px: 112 },
} as const;

export type AvatarSize = keyof typeof SIZES;

/**
 * A person's (circle) or a community's (14px corners) picture. Without a
 * picture it shows the first letter in Newsreader on sand. Decorative by
 * default (the name is usually next to it); pass `labelled` to announce it.
 */
export function Avatar({
  src,
  name,
  size = "md",
  shape = "person",
  labelled = false,
  ring,
  className,
}: {
  src?: string | null;
  name: string;
  size?: AvatarSize;
  shape?: "person" | "community";
  labelled?: boolean;
  /** An outline in a profile colour (hex), for Ostracon+ profiles. */
  ring?: string;
  className?: string;
}) {
  const s = SIZES[size];
  const initial = (name.replace(/^@/, "").trim().charAt(0) || "?").toUpperCase();
  return (
    <span
      role={labelled ? "img" : undefined}
      aria-label={labelled ? name : undefined}
      aria-hidden={labelled ? undefined : true}
      className={cn(
        "relative inline-grid shrink-0 select-none place-items-center overflow-hidden bg-sand text-ink",
        shape === "community" ? "rounded-tile" : "rounded-full",
        s.box,
        className,
      )}
      style={ring ? { boxShadow: `0 0 0 2px rgb(var(--paper)), 0 0 0 4px ${ring}` } : undefined}
    >
      {src ? (
        <Image src={src} alt="" fill sizes={`${s.px}px`} className="object-cover" unoptimized />
      ) : (
        <span className={cn("font-reading font-medium leading-none", s.text)}>{initial}</span>
      )}
    </span>
  );
}
