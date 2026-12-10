"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { IconX } from "@tabler/icons-react";

import { cn } from "@/lib/utils";

/**
 * A sheet: a bottom sheet on phones (slides up, grab handle, safe-area
 * padding), a centred card from 640px up. Built on Radix Dialog, so focus is
 * trapped, Escape closes it and the page behind is inert.
 *
 *   <Sheet open={open} onOpenChange={setOpen}>
 *     <SheetTrigger asChild><Button>Schedule</Button></SheetTrigger>
 *     <SheetContent title="Schedule this post" description="…">…</SheetContent>
 *   </Sheet>
 */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

export const SheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  Omit<React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, "title"> & {
    title: React.ReactNode;
    description?: React.ReactNode;
    /** Hide the title visually (it is still announced). */
    hideTitle?: boolean;
    footer?: React.ReactNode;
  }
>(({ className, children, title, description, hideTitle, footer, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/30 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
    <DialogPrimitive.Content
      ref={ref}
      data-keyboard-sheet
      {...(description ? {} : { "aria-describedby": undefined })}
      className={cn(
        "fixed z-50 flex max-h-[88dvh] flex-col bg-sheet text-ink shadow-pop focus:outline-none",
        // Phone: bottom sheet.
        "inset-x-0 bottom-0 rounded-t-[22px] border-t border-rule pb-[max(1rem,env(safe-area-inset-bottom))] data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out",
        // 640px up: a centred card.
        "sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[85dvh] sm:w-[min(32rem,calc(100vw-2rem))] sm:rounded-card-lg sm:border sm:pb-0 sm:data-[state=open]:animate-pop-in sm:data-[state=closed]:animate-pop-out",
        className,
      )}
      {...props}
    >
      <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-pill bg-rule-strong sm:hidden" />
      <div className="flex items-start justify-between gap-3 px-gutter pb-2 pt-3 sm:px-6 sm:pt-5">
        <div className={cn("flex min-w-0 flex-col gap-1", hideTitle && "sr-only")}>
          <DialogPrimitive.Title className="font-reading text-title font-medium">{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="text-ui text-pencil">{description}</DialogPrimitive.Description>
          ) : null}
        </div>
        <DialogPrimitive.Close
          className="press -mr-2 -mt-1 ml-auto grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink"
          aria-label="Close"
        >
          <IconX size={20} aria-hidden="true" />
        </DialogPrimitive.Close>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-gutter pb-4 sm:px-6 sm:pb-6">{children}</div>
      {footer && (
        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-rule px-gutter pt-3 sm:flex-row sm:justify-end sm:px-6 sm:pb-5">
          {footer}
        </div>
      )}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
SheetContent.displayName = "SheetContent";
