import type { CSSProperties } from "react";
import type { ProfileColourScheme } from "@ostracon/shared/profile-colours";

/** Text in a profile colour that can be read by day and by night: put both on the element. */
export function accentText(scheme: ProfileColourScheme): { className: string; style: CSSProperties } {
  return {
    className: "text-[color:var(--accent-day)] dark:text-[color:var(--accent-night)]",
    style: { "--accent-day": scheme.text.day, "--accent-night": scheme.text.night } as CSSProperties,
  };
}
