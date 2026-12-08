"use client";

import { useState } from "react";
import { IconEye, IconEyeOff } from "@tabler/icons-react";

import { Chip } from "@/components/ui/chip";

interface MutedShadeProps {
  labels: string[];
  children: React.ReactNode;
}

/** A Following post with tags you've muted: collapsed until you choose to see it. */
export default function MutedShade({ labels, children }: MutedShadeProps) {
  const [revealed, setRevealed] = useState(false);

  if (revealed) {
    return (
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setRevealed(false)}
          className="tap-extend inline-flex items-center gap-1.5 self-end px-1 text-ui-xs text-pencil hover:text-ink"
        >
          <IconEyeOff size={14} aria-hidden="true" />
          Collapse again
        </button>
        {children}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-card-lg border border-dashed border-rule-strong bg-paper p-4">
      <p className="text-ui font-semibold">Collapsed by your filters</p>
      <div className="flex flex-wrap gap-1.5">
        {labels.map((l) => (
          <Chip key={l}>{l}</Chip>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setRevealed(true)}
        className="tap-extend inline-flex items-center gap-1.5 self-start text-ui font-medium text-coral-ink hover:underline"
      >
        <IconEye size={16} aria-hidden="true" />
        Show anyway
      </button>
    </div>
  );
}
