"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { usePointerLight } from "@/hooks/use-pointer-light";

/**
 * A card: sheet background, rule border, 16–18px corners, the raised shadow.
 * - `interactive`: press state (scales to 0.985, the shadow shrinks). Use it
 *   when the whole card opens something.
 * - `light`: the desktop pointer light, for post cards.
 * - `flat`: no shadow (cards inside cards, settings groups).
 */
export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "article" | "section" | "li";
  interactive?: boolean;
  light?: boolean;
  flat?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

const PADDING = {
  none: "",
  sm: "p-3.5",
  md: "p-[18px]",
  lg: "p-7",
} as const;

export const Card = React.forwardRef<HTMLElement, CardProps>(
  (
    { as = "div", interactive, light, flat, padding = "md", className, onPointerMove, ...props },
    ref,
  ) => {
    const pointerLight = usePointerLight();
    const Component = as as React.ElementType;
    return (
      <Component
        ref={ref}
        className={cn(
          "rounded-card-lg border border-rule bg-sheet text-ink",
          !flat && "shadow-raised",
          interactive && "press-card cursor-pointer",
          light && "pointer-light",
          PADDING[padding],
          className,
        )}
        onPointerMove={
          light
            ? (e: React.PointerEvent<HTMLElement>) => {
                pointerLight.onPointerMove(e);
                onPointerMove?.(e);
              }
            : onPointerMove
        }
        {...props}
      />
    );
  },
);
Card.displayName = "Card";
