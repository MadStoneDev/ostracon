"use client";

import { useState } from "react";
import { IconEyeOff, IconEye } from "@tabler/icons-react";

interface MutedShadeProps {
  labels: string[];
  children: React.ReactNode;
}

export default function MutedShade({ labels, children }: MutedShadeProps) {
  const [revealed, setRevealed] = useState(false);

  if (revealed) {
    return (
      <div className="relative group">
        <div className="absolute -top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => setRevealed(false)}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/90 text-white shadow"
          >
            <IconEyeOff size={12} />
            Re-collapse
          </button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="my-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex-shrink-0">
          <IconEyeOff size={16} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold">Collapsed by your filters</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {labels.map((l) => (
              <span
                key={l}
                className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300"
              >
                {l}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline"
          >
            <IconEye size={12} />
            Show anyway
          </button>
        </div>
      </div>
    </div>
  );
}
