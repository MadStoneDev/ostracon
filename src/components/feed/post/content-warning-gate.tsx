"use client";

/**
 * A post with a content warning stays collapsed behind this until the reader
 * opens it (or has "Always show posts with a content warning open" on in
 * Settings). Feed.dc.html: a dashed panel, "Content warning: grief", "Tap
 * to read".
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
      className="press flex w-full flex-col items-start gap-1 rounded-field border border-dashed border-rule-strong bg-paper p-3.5 text-left text-ui text-ink hover:bg-sand"
    >
      <span className="font-semibold break-words">Content warning: {warning}</span>
      <span className="text-ui-sm text-pencil">Tap to read</span>
    </button>
  );
}
