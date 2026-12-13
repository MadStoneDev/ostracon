"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import { SUPPORT_REASONS } from "@ostracon/shared/support";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const reasons = SUPPORT_REASONS;

interface ContactReasonProps {
  value: string;
  onChange: (value: string) => void;
}

export function ContactReasonCombobox({ value, onChange }: ContactReasonProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const filteredReasons = React.useMemo(() => {
    if (!search) return reasons;
    return reasons.filter((reason) =>
      reason.label.toLowerCase().includes(search.toLowerCase()),
    );
  }, [search]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          role="combobox"
          aria-expanded={open}
          className={`min-h-tap px-3 py-2 w-full text-ui-lg text-left border border-rule-strong rounded-field bg-sheet hover:bg-sand focus-visible:outline-none focus-visible:border-coral-ink focus-visible:ring-2 focus-visible:ring-coral/50 ${
            value
              ? "text-ink"
              : "text-pencil"
          } transition-[background-color,border-color,box-shadow] duration-160 ease-out flex items-center justify-between`}
        >
          {value
            ? reasons.find((reason) => reason.value === value)?.label
            : "Select a reason"}
          <IconChevronDown stroke={1.5} aria-hidden="true" className="ml-2 h-4 w-4 shrink-0 text-pencil" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-full p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search reason..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            <CommandEmpty>No reason found.</CommandEmpty>
            <CommandGroup>
              {filteredReasons.map(
                (
                  reason, // Changed from reasons to filteredReasons
                ) => (
                  <CommandItem
                    key={reason.value}
                    value={reason.value}
                    onSelect={(currentValue) => {
                      onChange(currentValue === value ? "" : currentValue);
                      setOpen(false);
                    }}
                  >
                    <IconCheck
                      stroke={1.5}
                      aria-hidden="true"
                      className={cn(
                        "mr-2 h-4 w-4",
                        value === reason.value ? "opacity-100" : "opacity-0",
                      )}
                    />
                    {reason.label}
                  </CommandItem>
                ),
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
