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

export type Visibility = "public" | "followers" | "mutuals" | "ghost";

interface Props {
  value: Visibility;
  onChange: (v: Visibility) => void;
  /** Options that can't be picked right now (e.g. for anonymous posts). */
  only?: readonly Visibility[];
}

const OPTIONS: Array<{
  value: Visibility;
  label: string;
  hint: string;
  icon: React.ReactNode;
}> = [
  {
    value: "public",
    label: "Public",
    hint: "Anyone can find and read this post.",
    icon: <IconWorld size={16} />,
  },
  {
    value: "followers",
    label: "Followers",
    hint: "Only people who follow you.",
    icon: <IconUsers size={16} />,
  },
  {
    value: "mutuals",
    label: "Mutuals",
    hint: "Only people you follow back.",
    icon: <IconHeartHandshake size={16} />,
  },
  {
    value: "ghost",
    label: "Unlisted",
    hint: "Hidden from all feeds. Share the link manually.",
    icon: <IconGhost3 size={16} />,
  },
];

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
        className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-full transition-all ${
          value === "public"
            ? "bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-dark/70 dark:text-light/70"
            : "bg-primary/10 text-primary border border-primary/30"
        }`}
      >
        {current.icon}
        <span>{current.label}</span>
        <IconChevronDown size={12} className="opacity-60" />
      </button>

      {open && (
        <div className="absolute z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] right-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl p-2">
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
                  className={`flex items-start gap-3 px-3 py-2.5 text-left rounded-lg transition-colors ${
                    active
                      ? "bg-primary/10"
                      : "hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  <span
                    className={`p-1.5 rounded-md flex-shrink-0 ${
                      active
                        ? "bg-primary text-light"
                        : "bg-neutral-100 dark:bg-neutral-800"
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold">{opt.label}</span>
                      {active && (
                        <IconCheck size={12} className="text-primary" />
                      )}
                    </span>
                    <span className="block text-xs opacity-60 mt-0.5">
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
