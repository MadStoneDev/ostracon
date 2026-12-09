import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { IconLoader2 } from "@tabler/icons-react"

import { cn } from "@/lib/utils"

/**
 * Buttons (DESIGN.md "Controls"): fully rounded, 44–52px tall.
 * - primary: ink fill, the main action on a screen ("Post").
 * - accent: coral fill with ink text, for the one action the app wants
 *   ("Join Ostracon"). Use sparingly: coral is where the app responds.
 * - secondary: outline ("Save draft").
 * - ghost: no chrome until hovered.
 * - danger: destructive confirmations only.
 */
const buttonVariants = cva(
  "press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-pill font-sans font-medium select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-ink text-paper hover:bg-ink/90",
        accent: "bg-coral text-on-coral hover:bg-coral/90",
        secondary: "border border-rule-strong bg-transparent text-ink hover:bg-sand",
        ghost: "bg-transparent text-ink hover:bg-sand",
        danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
      },
      size: {
        sm: "tap-extend h-9 px-4 text-ui [&_svg]:size-4",
        md: "h-11 px-5 text-ui-lg [&_svg]:size-5",
        lg: "h-[52px] px-6 text-ui-lg [&_svg]:size-5",
        icon: "h-11 w-11 [&_svg]:size-[22px]",
        "icon-sm": "tap-extend h-9 w-9 [&_svg]:size-5",
      },
      block: {
        true: "w-full",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render the child (a Link, say) with the button's styles. */
  asChild?: boolean
  /** Shows a spinner, disables the button and sets aria-busy. */
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, block, asChild = false, loading = false, disabled, children, ...props },
    ref
  ) => {
    const classes = cn(buttonVariants({ variant, size, block }), className)
    if (asChild) {
      return (
        <Slot className={classes} ref={ref} {...props}>
          {children}
        </Slot>
      )
    }
    return (
      <button
        ref={ref}
        type={props.type ?? "button"}
        className={classes}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && <IconLoader2 className="animate-spin" aria-hidden="true" />}
        {children}
      </button>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
