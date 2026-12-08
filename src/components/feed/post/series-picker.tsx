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
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-full bg-sand hover:bg-ink/10 text-ink transition-colors min-h-9"
        >
          <IconBookmarks size={14} />
          <span>Add to thread</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-coral-tint text-ink border border-coral/40">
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
            aria-label="Remove from thread"
            className="opacity-70 hover:opacity-100"
          >
            <IconX size={14} />
          </button>
        </div>
      )}

      {open && (
        <div className="absolute z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] right-0 bg-sheet text-ink border border-rule rounded-card shadow-pop p-4">
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <label className="text-xs font-semibold opacity-70">Thread name</label>
              <input
                type="text"
                value={seriesTitle}
                onChange={(e) => onChange(e.target.value, seriesPosition)}
                placeholder="e.g. Night shifts"
                className="w-full px-3 py-2 text-sm rounded-field bg-sheet border border-rule-strong focus-visible:border-coral-ink focus-visible:outline-none"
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
                className="w-full px-3 py-2 text-sm rounded-field bg-sheet border border-rule-strong focus-visible:border-coral-ink focus-visible:outline-none"
              />
            </div>

            {existing.length > 0 && (
              <div className="grid gap-1.5 pt-2 border-t border-rule">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold opacity-70">Your threads</span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-1 text-xs text-coral-ink hover:underline"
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
                      className="flex items-center justify-between px-2 py-1.5 text-left rounded-md hover:bg-sand transition-colors"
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
              <p className="text-xs opacity-60 flex items-center gap-1.5 pt-2 border-t border-rule">
                <IconPlus size={12} />
                This will be your first thread.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
