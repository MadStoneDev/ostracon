import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { IconX } from "@tabler/icons-react";

import { cn } from "@/lib/utils";

/**
 * Chips and tags: 28px, fully rounded, 12px medium text.
 * - neutral: sand (tags, "CW · grief")
 * - selected: coral-tint with ink text (a picked filter)
 * - outline: rule border
 * - solid: ink fill (the NSFW chip)
 * A chip with onClick is a button (aria-pressed when `selected` is given);
 * with onRemove it gets a remove button. Interactive chips keep a 44px hit
 * area.
 */
const chipVariants = cva(
  "inline-flex h-7 max-w-full items-center gap-1.5 whitespace-nowrap rounded-pill px-3 font-sans text-ui-xs font-medium [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-sand text-ink",
        selected: "bg-coral-tint text-ink",
        outline: "border border-rule text-ink",
        solid: "bg-ink text-paper",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export interface ChipProps extends VariantProps<typeof chipVariants> {
  children: React.ReactNode;
  icon?: React.ReactNode;
  onClick?: () => void;
  /** For toggle chips: sets aria-pressed and the selected look. */
  selected?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  className?: string;
  title?: string;
}

export function Chip({
  children,
  icon,
  variant,
  onClick,
  selected,
  onRemove,
  removeLabel,
  className,
  title,
}: ChipProps) {
  const look = selected ? "selected" : variant;
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        title={title}
        className={cn(
          chipVariants({ variant: look }),
          "press tap-extend after:-inset-y-2",
          !selected && look !== "solid" && "hover:bg-ink/10",
          className,
        )}
      >
        {icon}
        <span className="truncate">{children}</span>
      </button>
    );
  }
  return (
    <span className={cn(chipVariants({ variant: look }), onRemove && "pr-1", className)} title={title}>
      {icon}
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ?? `Remove ${typeof children === "string" ? children : "tag"}`}
          className="tap-extend after:-inset-3 grid size-5 place-items-center rounded-full hover:bg-ink/10"
        >
          <IconX aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

/** A content-warning chip: "CW · grief". */
export function CwChip({ label, className }: { label: string; className?: string }) {
  return (
    <Chip className={className} title={`Content warning: ${label}`}>
      <span aria-hidden="true">CW · </span>
      <span className="sr-only">Content warning: </span>
      {label}
    </Chip>
  );
}

/** The NSFW chip: ink fill. */
export function NsfwChip({ className }: { className?: string }) {
  return (
    <Chip variant="solid" className={className} title="Not safe for work">
      NSFW
    </Chip>
  );
}

export { chipVariants };
