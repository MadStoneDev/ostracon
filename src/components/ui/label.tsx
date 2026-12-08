import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * A field label. `caps` gives the design's small-caps label style (12px,
 * 600, tracked, uppercase) for section headings and grouped settings.
 */
export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  caps?: boolean;
  /** Secondary text under the label. */
  hint?: React.ReactNode;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, caps, hint, children, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(
        "flex flex-col gap-0.5",
        caps ? "text-label uppercase text-pencil" : "text-ui-sm font-medium text-ink",
        className,
      )}
      {...props}
    >
      <span>{children}</span>
      {hint && <span className="text-ui-sm font-normal normal-case tracking-normal text-pencil">{hint}</span>}
    </label>
  ),
);
Label.displayName = "Label";

/** A label, control and optional error message, stacked. */
export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} hint={hint}>
        {label}
      </Label>
      {children}
      {error && (
        <p id={`${htmlFor}-error`} role="alert" className="text-ui-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
