"use client";

import { useEffect, useRef, useState } from "react";
import { IconCalendarClock, IconX } from "@tabler/icons-react";

interface SchedulePickerProps {
  scheduledFor: string | null;
  onChange: (iso: string | null) => void;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d.toISOString();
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
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-full bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-dark/70 dark:text-light/70 transition-all"
        >
          <IconCalendarClock size={14} />
          <span>Schedule</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
          <IconCalendarClock size={14} />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-xs font-semibold"
          >
            {formatShort(scheduledFor!)}
          </button>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Cancel schedule"
            className="opacity-70 hover:opacity-100"
          >
            <IconX size={14} />
          </button>
        </div>
      )}

      {open && (
        <div className="absolute z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] right-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl p-4">
          <div className="grid gap-2">
            <label className="text-xs font-semibold opacity-70">Publish at</label>
            <input
              type="datetime-local"
              value={toLocalInput(scheduledFor)}
              min={toLocalInput(new Date(Date.now() + 5 * 60 * 1000).toISOString())}
              onChange={(e) => onChange(fromLocalInput(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none"
            />
            <p className="text-xs opacity-60">
              Your post stays hidden until this time, then appears in feeds automatically.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
