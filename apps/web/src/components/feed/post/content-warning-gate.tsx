"use client";

import { postCoverLabel, type PostCover } from "@ostracon/shared/post-rules";

/**
 * A post's text stays collapsed behind this until the reader opens it: a
 * tag they've muted ("Has a tag you've muted: … · Show anyway"), or a
 * content warning ("Content warning: grief · Tap to read") unless they have
 * "Always show posts with a content warning open" on in Settings.
 * Feed.dc.html: a dashed panel. The words are shared with the app.
 */
export function ContentWarningGate({
  warning,
  cover,
  onOpen,
}: {
  /** The content warning (or give `cover`). */
  warning?: string;
  cover?: PostCover;
  onOpen: () => void;
}) {
  const { title, action } = postCoverLabel(cover ?? { kind: "cw", warning: warning ?? "" });
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="press flex w-full flex-col items-start gap-1 rounded-field border border-dashed border-rule-strong bg-paper p-3.5 text-left text-ui text-ink hover:bg-sand"
    >
      <span className="font-semibold break-words">{title}</span>
      <span className="text-ui-sm text-pencil">{action}</span>
    </button>
  );
}
