import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * tailwind-merge, taught the design system's custom scales so that, say,
 * `text-ui` (a size) and `text-ink` (a colour) don't cancel each other out.
 * Keep in step with tailwind.config.ts.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "label", "ui-xs", "ui-sm", "ui", "ui-lg", "body-sm", "body",
            "body-lg", "title", "h2", "h1", "display", "hero",
          ],
        },
      ],
      shadow: [{ shadow: ["raised", "lifted", "pressed", "pop", "write"] }],
      rounded: [
        { rounded: ["card", "card-lg", "field", "field-lg", "cover", "tile", "pill"] },
      ],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
