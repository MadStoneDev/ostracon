"use client"

import * as React from "react"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { DayPicker } from "react-day-picker"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

export type CalendarProps = React.ComponentProps<typeof DayPicker>

/** react-day-picker v9 (React 19), styled as before. */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        months: "relative flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-4",
        month_caption: "flex justify-center pt-1 relative items-center h-9",
        caption_label: "text-ui font-medium text-ink",
        nav: "absolute inset-x-1 top-1 z-10 flex items-center justify-between",
        button_previous: cn(
          buttonVariants({ variant: "secondary", size: "icon-sm" }),
          "bg-transparent p-0"
        ),
        button_next: cn(
          buttonVariants({ variant: "secondary", size: "icon-sm" }),
          "bg-transparent p-0"
        ),
        month_grid: "w-full border-collapse space-y-1",
        weekdays: "flex",
        weekday:
          "text-pencil rounded-md w-10 font-normal text-ui-xs",
        week: "flex w-full mt-2",
        day: cn(
          "relative p-0 text-center text-ui focus-within:relative focus-within:z-20 [&:has([aria-selected])]:bg-sand",
          props.mode === "range"
            ? "[&.day-range-end]:rounded-r-md [&.day-range-start]:rounded-l-md first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md"
            : "[&:has([aria-selected])]:rounded-md"
        ),
        day_button: cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "h-10 w-10 p-0 font-normal aria-selected:opacity-100"
        ),
        range_start: "day-range-start",
        range_end: "day-range-end",
        selected:
          "[&>button]:bg-coral [&>button]:text-on-coral [&>button:hover]:bg-coral [&>button:hover]:text-on-coral [&>button:focus]:bg-coral [&>button:focus]:text-on-coral",
        today: "[&>button]:bg-sand [&>button]:text-ink [&>button]:font-semibold",
        outside:
          "day-outside text-pencil aria-selected:bg-sand/50 aria-selected:text-pencil",
        disabled: "text-pencil opacity-50",
        range_middle:
          "aria-selected:bg-sand aria-selected:text-ink",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ className, orientation }) =>
          orientation === "left" ? (
            <IconChevronLeft stroke={1.5} aria-hidden="true" className={cn("h-4 w-4", className)} />
          ) : (
            <IconChevronRight stroke={1.5} aria-hidden="true" className={cn("h-4 w-4", className)} />
          ),
      }}
      {...props}
    />
  )
}
Calendar.displayName = "Calendar"

export { Calendar }
