"use client";

import * as React from "react";
import { IconChevronRight, IconHeartHandshake } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { CrisisDialog } from "@/components/crisis/need-help-now";
import { CONFIRM_SENSITIVE_PROMPT } from "@ostracon/shared/post-rules";

/**
 * Before a post or chapter with crisis wording goes up (the server answered
 * 409 confirm_sensitive on publish, edit or schedule; F.33): a bottom sheet
 * that says it gently, offers help now (the crisis lines), then asks
 * whether to mark it sensitive. "Mark sensitive and post", "Post as is", or
 * "Keep writing" (closes it; the text stays). Replaces the crisis panel
 * that used to show after posting (comments and messages keep theirs).
 */
export function ConfirmSensitiveSheet({
  open,
  busy = false,
  onAnswer,
  onKeepWriting,
}: {
  open: boolean;
  busy?: boolean;
  onAnswer: (answer: "sensitive" | "as_is") => void;
  onKeepWriting: () => void;
}) {
  const [helpOpen, setHelpOpen] = React.useState(false);
  const p = CONFIRM_SENSITIVE_PROMPT;
  return (
    <>
      <Sheet open={open && !helpOpen} onOpenChange={(o) => !o && !helpOpen && onKeepWriting()}>
        <SheetContent title={p.title} description={p.body}>
          <div className="flex flex-col gap-3 overflow-y-auto px-gutter pb-4 sm:px-6 sm:pb-6">
            {/* The crisis style (DESIGN.md): soft coral, coral-ink text. */}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="press flex min-h-12 items-center gap-2.5 rounded-card bg-coral-tint px-3.5 text-left text-ui font-semibold text-coral-ink"
            >
              <IconHeartHandshake size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
              <span className="flex-1">{p.help}</span>
              <IconChevronRight size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
            </button>
            <hr className="border-rule" />
            <p className="text-ui text-ink">{p.question}</p>
            <div className="flex flex-col gap-2">
              <Button block variant="accent" loading={busy} onClick={() => onAnswer("sensitive")}>
                {p.confirm}
              </Button>
              <Button block variant="secondary" disabled={busy} onClick={() => onAnswer("as_is")}>
                {p.postAsIs}
              </Button>
              <Button block variant="ghost" onClick={onKeepWriting}>
                {p.cancel}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
      <CrisisDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </>
  );
}
