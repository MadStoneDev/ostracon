"use client";

import { useState } from "react";

import { CrisisDialog } from "@/components/crisis/need-help-now";

/**
 * "Need to talk to someone?" in the desktop side column: Lifeline and 000,
 * and the full crisis panel behind "More help lines".
 */
export default function HelpLinesCard() {
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-labelledby="side-help"
      className="flex flex-col gap-1.5 rounded-card-lg border border-rule bg-sheet p-[18px]"
    >
      <h2 id="side-help" className="text-label uppercase text-pencil">
        Need to talk to someone?
      </h2>
      <p className="text-ui leading-relaxed">
        Lifeline{" "}
        <a href="tel:131114" className="font-medium underline-offset-2 hover:underline">
          13 11 14
        </a>{" "}
        · Emergency{" "}
        <a href="tel:000" className="font-medium underline-offset-2 hover:underline">
          000
        </a>
      </p>
      <CrisisDialog
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button
            type="button"
            className="tap-extend self-start text-ui text-coral-ink underline-offset-2 hover:underline"
          >
            More help lines
          </button>
        }
      />
    </section>
  );
}
