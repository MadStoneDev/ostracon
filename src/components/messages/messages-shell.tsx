"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Messages layout. Phone: the inbox at /messages, the conversation on its
 * own page. Desktop (from 1024px): two panes inside the main area, the
 * inbox on the left and the open conversation (or a prompt) on the right.
 * `data-wide-main` lets the shell give the panes the side column's room
 * (globals.css).
 */
export default function MessagesShell({
  inbox,
  children,
}: {
  inbox: React.ReactNode;
  children: React.ReactNode;
}) {
  const segment = useSelectedLayoutSegment();
  const open = segment !== null;

  return (
    <div
      data-wide-main
      className="flex min-h-0 flex-1 lg:h-[calc(100dvh-4.5rem)] lg:flex-none lg:overflow-hidden lg:rounded-card-lg lg:border lg:border-rule lg:bg-sheet lg:shadow-raised"
    >
      <aside
        aria-label="Conversations"
        className={cn(
          "min-h-0 flex-col lg:flex lg:w-[340px] lg:shrink-0 lg:border-r lg:border-rule xl:w-[360px]",
          open ? "hidden" : "flex flex-1 lg:flex-none",
        )}
      >
        {inbox}
      </aside>
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex lg:bg-paper", open ? "flex" : "hidden")}>
        {children}
      </section>
    </div>
  );
}
