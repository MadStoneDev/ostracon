"use client";

import { useEffect, useRef, useState } from "react";
import {
  IconWorld,
  IconUsers,
  IconHeartHandshake,
  IconGhost3,
  IconChevronDown,
  IconCheck,
} from "@tabler/icons-react";

import { LINK_ONLY_NOTE, VISIBILITY_OPTIONS, type PostVisibility } from "@ostracon/shared/post-rules";

export type Visibility = PostVisibility;

interface Props {
  value: Visibility;
  onChange: (v: Visibility) => void;
  /** Options that can't be picked right now (e.g. for anonymous posts). */
  only?: readonly Visibility[];
}

// The labels and lines are the app's too (packages/shared/src/post-rules.ts, F.30).
const ICONS: Record<Visibility, React.ReactNode> = {
  public: <IconWorld size={16} stroke={1.5} aria-hidden="true" />,
  followers: <IconUsers size={16} stroke={1.5} aria-hidden="true" />,
  mutuals: <IconHeartHandshake size={16} stroke={1.5} aria-hidden="true" />,
  ghost: <IconGhost3 size={16} stroke={1.5} aria-hidden="true" />,
};

const OPTIONS = VISIBILITY_OPTIONS.map((o) => ({
  value: o.value,
  label: o.label,
  hint: o.value === "ghost" ? `${o.detail}. ${LINK_ONLY_NOTE}` : `${o.detail}.`,
  icon: ICONS[o.value],
}));

export default function VisibilityPicker({ value, onChange, only }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = OPTIONS.find((o) => o.value === value) ?? OPTIONS[0];

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`press tap-extend flex items-center gap-2 min-h-9 px-3 py-2 text-ui-xs font-medium rounded-pill ${
          value === "public"
            ? "bg-sand hover:bg-ink/10 text-ink"
            : "bg-coral-tint text-ink border border-coral/40"
        }`}
      >
        {current.icon}
        <span>{current.label}</span>
        <IconChevronDown size={12} stroke={1.5} className="text-pencil" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] right-0 bg-sheet text-ink border border-rule rounded-card shadow-pop p-2">
          <div className="grid gap-1">
            {OPTIONS.filter((opt) => !only || only.includes(opt.value)).map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex items-start gap-3 min-h-tap px-3 py-2.5 text-left rounded-field transition-colors duration-160 ease-out ${
                    active
                      ? "bg-coral-tint"
                      : "hover:bg-sand"
                  }`}
                >
                  <span
                    className={`p-1.5 rounded-md flex-shrink-0 ${
                      active
                        ? "bg-coral text-on-coral"
                        : "bg-sand"
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="text-ui font-semibold">{opt.label}</span>
                      {active && (
                        <IconCheck size={12} stroke={1.5} className="text-ink" aria-hidden="true" />
                      )}
                    </span>
                    <span className="block text-ui-xs text-pencil mt-0.5">
                      {opt.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
