"use client";

import { useEffect, useRef, useState } from "react";
import { IconBookmarks, IconChevronDown, IconPlus, IconX } from "@tabler/icons-react";
import { listMySeries, type SeriesSummary } from "@/actions/series-actions";

interface SeriesPickerProps {
  seriesTitle: string;
  seriesPosition: number | null;
  onChange: (title: string, position: number | null) => void;
}

export default function SeriesPicker({
  seriesTitle,
  seriesPosition,
  onChange,
}: SeriesPickerProps) {
  const [open, setOpen] = useState(false);
  const [existing, setExisting] = useState<SeriesSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    if (!open || loaded) return;
    listMySeries().then((s) => {
      setExisting(s);
      setLoaded(true);
    });
  }, [open, loaded]);

  const hasSeries = seriesTitle.trim().length > 0;

  return (
    <div ref={ref} className="relative">
      {!hasSeries ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-full bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-dark/70 dark:text-light/70 transition-all"
        >
          <IconBookmarks size={14} />
          <span>Add to series</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-primary/10 text-primary border border-primary/30">
          <IconBookmarks size={14} />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-xs font-semibold max-w-[10rem] truncate"
          >
            {seriesTitle}
            {seriesPosition ? ` · #${seriesPosition}` : ""}
          </button>
          <button
            type="button"
            onClick={() => onChange("", null)}
            aria-label="Remove from series"
            className="opacity-70 hover:opacity-100"
          >
            <IconX size={14} />
          </button>
        </div>
      )}

      {open && (
        <div className="absolute z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] right-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl p-4">
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <label className="text-xs font-semibold opacity-70">Series name</label>
              <input
                type="text"
                value={seriesTitle}
                onChange={(e) => onChange(e.target.value, seriesPosition)}
                placeholder="e.g. The Office Diaries"
                className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none"
                autoFocus
              />
            </div>

            <div className="grid gap-1.5">
              <label className="text-xs font-semibold opacity-70">Part # (optional)</label>
              <input
                type="number"
                min={1}
                value={seriesPosition ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  onChange(seriesTitle, v === "" ? null : Math.max(1, parseInt(v, 10) || 1));
                }}
                placeholder="1, 2, 3…"
                className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none"
              />
            </div>

            {existing.length > 0 && (
              <div className="grid gap-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold opacity-70">Your series</span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    <IconChevronDown size={12} />
                    Close
                  </button>
                </div>
                <div className="max-h-40 overflow-y-auto grid gap-1">
                  {existing.map((s) => (
                    <button
                      key={s.slug}
                      type="button"
                      onClick={() => onChange(s.title, seriesPosition ?? s.count + 1)}
                      className="flex items-center justify-between px-2 py-1.5 text-left rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      <span className="text-sm truncate">{s.title}</span>
                      <span className="text-xs opacity-50 flex-shrink-0 ml-2">
                        {s.count} post{s.count === 1 ? "" : "s"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {existing.length === 0 && loaded && (
              <p className="text-xs opacity-60 flex items-center gap-1.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <IconPlus size={12} />
                This will be your first series.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
