"use client";

import { IconAlertTriangle } from "@tabler/icons-react";

/**
 * A post with a content warning stays collapsed behind this until the reader
 * opens it (or has "Always show posts with a content warning open" on in
 * Settings).
 */
export function ContentWarningGate({
  warning,
  onOpen,
}: {
  warning: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="mt-3 mb-3 w-full flex items-center gap-2 px-4 py-4 text-left text-sm rounded-lg border border-amber-500/40 bg-amber-500/10 text-dark dark:text-light hover:bg-amber-500/15 transition-colors"
    >
      <IconAlertTriangle size={18} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <span className="min-w-0">
        <span className="font-semibold">Content warning:</span>{" "}
        <span className="break-words">{warning}</span>
        <span className="opacity-60"> · Tap to read</span>
      </span>
    </button>
  );
}
