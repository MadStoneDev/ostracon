import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Text fields (DESIGN.md "Controls"): sheet background, rule-strong border,
 * 12px corners, 46px tall, coral focus ring. Pair with <Label>; pass
 * `invalid` to mark an error (and point aria-describedby at the message).
 */
const fieldClasses =
  "w-full rounded-field border border-rule-strong bg-sheet px-3.5 font-sans text-ui-lg text-ink placeholder:text-pencil/80 transition-colors duration-160 ease-out hover:border-pencil/60 focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, invalid, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      aria-invalid={invalid || undefined}
      className={cn(fieldClasses, "h-[46px]", className)}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  /** Set in the reading face (Newsreader), for writing posts. */
  reading?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid, reading, rows = 4, ...props }, ref) => (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(
        fieldClasses,
        "min-h-[96px] resize-y py-3",
        reading && "rounded-field-lg font-reading text-body-sm",
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";
