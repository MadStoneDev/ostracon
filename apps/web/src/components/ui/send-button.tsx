"use client";

import * as React from "react";
import { IconLoader2, IconSend } from "@tabler/icons-react";

import { cn } from "@/lib/utils";

/**
 * The send button on every reply box, chat box and the composer: a 44px coral
 * circle with Tabler's send icon in ink (DESIGN.md: coral always carries ink).
 * Sand with a pencil icon while there's nothing to send. Give it an
 * accessible name that says who is sending ("Send comment as @handle",
 * "Post anonymously").
 */
export const SendButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; "aria-label": string }
>(({ className, loading = false, disabled, type = "submit", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    className={cn(
      "press grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-160 ease-out",
      "bg-coral text-on-coral hover:bg-coral/90",
      "disabled:bg-sand disabled:text-pencil disabled:hover:bg-sand",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-ink",
      className,
    )}
    {...props}
  >
    {loading ? (
      <IconLoader2 size={20} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
    ) : (
      <IconSend size={20} stroke={1.75} aria-hidden="true" />
    )}
  </button>
));
SendButton.displayName = "SendButton";
