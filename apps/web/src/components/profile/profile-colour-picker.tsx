"use client";

import { useRef } from "react";
import { IconBan } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { PROFILE_COLOURS, PROFILE_COLOUR_IDS, type ProfileColourId } from "@ostracon/shared/profile-colours";

/**
 * The profile colour (Ostracon+, PlusProfile.dc.html): 44px swatches, the
 * chosen one ringed in ink. "None" is the ordinary profile. A radio group:
 * the arrow keys move between them.
 */
export function ProfileColourPicker({
  value,
  onChange,
}: {
  value: ProfileColourId | null;
  onChange: (value: ProfileColourId | null) => void;
}) {
  const options: (ProfileColourId | null)[] = [null, ...PROFILE_COLOUR_IDS];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const name = (id: ProfileColourId | null) => (id ? PROFILE_COLOURS[id].name : "None");

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next]);
    refs.current[next]?.focus();
  };

  return (
    <div id="profile-colour" className="grid scroll-mt-24 gap-2">
      <span id="profile-colour-label" className="text-label uppercase text-pencil">
        Profile colour · {name(value)}
      </span>
      <div role="radiogroup" aria-labelledby="profile-colour-label" className="flex flex-wrap gap-3">
        {options.map((id, i) => {
          const on = id === value;
          const scheme = id && PROFILE_COLOURS[id];
          return (
            <button
              key={id ?? "none"}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={name(id)}
              title={name(id)}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "press grid size-11 place-items-center rounded-full ring-offset-2 ring-offset-paper",
                on ? "ring-[3px] ring-ink" : "ring-1 ring-rule-strong",
              )}
              style={scheme ? { background: `linear-gradient(135deg, ${scheme.light} 50%, ${scheme.main} 50%)` } : undefined}
            >
              {!id && <IconBan size={20} className="text-pencil" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p className="text-ui-xs text-pencil">Your banner (when you haven&apos;t added one), the ring round your photo and your badge.</p>
    </div>
  );
}
