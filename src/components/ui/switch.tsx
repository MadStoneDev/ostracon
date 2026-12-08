"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * An on/off switch: role="switch", a 44px hit area around a 44×26 track.
 * Off is a rule-strong track; on is ink. Give it a visible <label htmlFor>
 * or an aria-label.
 *
 * `onChange` is kept for the settings screens written before E.1;
 * `onCheckedChange` is the same thing.
 */
export interface SwitchProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  onChange?: (checked: boolean) => void;
}

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ checked, onCheckedChange, onChange, disabled, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        onCheckedChange?.(!checked);
        onChange?.(!checked);
      }}
      className={cn(
        "group inline-flex h-11 w-[52px] shrink-0 items-center justify-center rounded-pill disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative flex h-[26px] w-11 items-center rounded-pill p-[3px] transition-colors duration-200 ease-out",
          checked ? "bg-ink" : "bg-rule-strong",
        )}
      >
        <span
          className={cn(
            "h-5 w-5 rounded-full bg-sheet shadow-pressed transition-transform duration-200 ease-out motion-reduce:transition-none",
            checked ? "translate-x-[18px]" : "translate-x-0",
          )}
        />
      </span>
    </button>
  ),
);
Switch.displayName = "Switch";

export default Switch;
