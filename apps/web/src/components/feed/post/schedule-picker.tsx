"use client";

import { useEffect, useRef, useState } from "react";
import { IconCalendarClock, IconX } from "@tabler/icons-react";
import { fromLocalInput, toLocalInput } from "@/lib/local-time";

interface SchedulePickerProps {
  scheduledFor: string | null;
  onChange: (iso: string | null) => void;
}

function formatShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function SchedulePicker({ scheduledFor, onChange }: SchedulePickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const hasSchedule = !!scheduledFor && new Date(scheduledFor).getTime() > Date.now();

  return (
    <div ref={ref} className="relative">
      {!hasSchedule ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="press tap-extend flex items-center gap-2 px-3 py-2 text-ui-xs font-medium rounded-pill bg-sand hover:bg-ink/10 text-ink min-h-9"
        >
          <IconCalendarClock size={14} stroke={1.5} aria-hidden="true" />
          <span>Schedule</span>
        </button>
      ) : (
        <div className="flex items-center gap-1 pl-3 rounded-pill bg-amber-tint text-amber-ink min-h-9">
          <IconCalendarClock size={14} stroke={1.5} aria-hidden="true" />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="tap-extend inline-flex items-center min-h-9 px-1 rounded-pill text-ui-xs font-semibold"
          >
            {formatShort(scheduledFor!)}
          </button>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Cancel schedule"
            className="tap-extend grid place-content-center size-9 rounded-pill hover:bg-amber-ink/10"
          >
            <IconX size={14} stroke={1.5} aria-hidden="true" />
          </button>
        </div>
      )}

      {open && (
        <div className="absolute z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] right-0 bg-sheet text-ink border border-rule rounded-card shadow-pop p-4">
          <div className="grid gap-2">
            <label className="text-label uppercase text-pencil">Publish at</label>
            <input
              type="datetime-local"
              value={toLocalInput(scheduledFor)}
              min={toLocalInput(new Date(Date.now() + 5 * 60 * 1000).toISOString())}
              onChange={(e) => onChange(fromLocalInput(e.target.value))}
              className="w-full min-h-tap px-3 py-2 text-ui rounded-field bg-sheet text-ink border border-rule-strong focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
            />
            <p className="text-ui-xs text-pencil">
              Your post stays hidden until this time, then appears in feeds automatically.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
