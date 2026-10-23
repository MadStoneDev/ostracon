"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { IconFilter, IconEyeOff, IconEye, IconCheck } from "@tabler/icons-react";

type SensitiveTag = {
  slug: string;
  tag: string;
  category: "kink" | "trigger" | "theme";
  description: string | null;
};

type Mode = "block" | "mute" | "allow";

interface Props {
  blocklist: string[];
  mutelist: string[];
  onChange: (blocklist: string[], mutelist: string[]) => void;
}

const CATEGORY_ORDER: Array<SensitiveTag["category"]> = ["trigger", "kink", "theme"];

const CATEGORY_LABELS: Record<SensitiveTag["category"], string> = {
  trigger: "Content warnings",
  kink: "Kinks & adult content",
  theme: "Themes",
};

const CATEGORY_DESC: Record<SensitiveTag["category"], string> = {
  trigger: "Readers can hide or collapse these when they might be harmful.",
  kink: "Discovery descriptors for adult content. Block to hide, mute to collapse.",
  theme: "Mood and story shape — collapse is enough for most folks.",
};

export default function ContentTagFilters({ blocklist, mutelist, onChange }: Props) {
  const [tags, setTags] = useState<SensitiveTag[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("tags")
      .select("slug, tag, category, description")
      .eq("is_sensitive", true)
      .order("tag")
      .then(({ data }) => {
        setTags(
          (data ?? []).filter(
            (t): t is SensitiveTag =>
              !!t.slug && !!t.tag && !!t.category &&
              ["kink", "trigger", "theme"].includes(t.category),
          ),
        );
        setLoaded(true);
      });
  }, []);

  const modeFor = (slug: string): Mode => {
    if (blocklist.includes(slug)) return "block";
    if (mutelist.includes(slug)) return "mute";
    return "allow";
  };

  const setMode = (slug: string, next: Mode) => {
    const nextBlock = blocklist.filter((s) => s !== slug);
    const nextMute = mutelist.filter((s) => s !== slug);
    if (next === "block") nextBlock.push(slug);
    if (next === "mute") nextMute.push(slug);
    onChange(nextBlock, nextMute);
  };

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    items: tags.filter((t) => t.category === cat),
  })).filter((g) => g.items.length > 0);

  return (
    <section className="mt-8">
      <div className="mb-4 flex items-start gap-3">
        <div className="p-2 rounded-lg bg-primary/10 text-primary flex-shrink-0">
          <IconFilter size={18} />
        </div>
        <div>
          <h2 className="text-lg font-bold">Content filters</h2>
          <p className="text-sm opacity-60 mt-0.5">
            Choose what you want to see, skip, or be warned about. Three states:
            <span className="font-semibold"> show</span>,
            <span className="font-semibold"> collapse</span> (click to reveal), or
            <span className="font-semibold"> hide</span>.
          </p>
        </div>
      </div>

      {!loaded ? (
        <div className="py-8 text-center text-sm opacity-50">Loading filters…</div>
      ) : grouped.length === 0 ? (
        <div className="py-8 text-center text-sm opacity-50">
          No sensitive tags configured yet.
        </div>
      ) : (
        <div className="grid gap-6">
          {grouped.map(({ cat, items }) => (
            <div key={cat}>
              <h3 className="text-sm font-bold mb-1">{CATEGORY_LABELS[cat]}</h3>
              <p className="text-xs opacity-60 mb-3">{CATEGORY_DESC[cat]}</p>
              <ul className="grid gap-1.5">
                {items.map((t) => {
                  const mode = modeFor(t.slug);
                  return (
                    <li
                      key={t.slug}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-900/50"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{t.tag}</div>
                        {t.description && (
                          <div className="text-xs opacity-60 truncate">
                            {t.description}
                          </div>
                        )}
                      </div>
                      <div className="flex rounded-full bg-white dark:bg-neutral-800 p-0.5 text-xs font-semibold flex-shrink-0">
                        <SegButton
                          active={mode === "allow"}
                          onClick={() => setMode(t.slug, "allow")}
                          label="Show"
                          icon={<IconCheck size={12} />}
                          tone="green"
                        />
                        <SegButton
                          active={mode === "mute"}
                          onClick={() => setMode(t.slug, "mute")}
                          label="Collapse"
                          icon={<IconEye size={12} />}
                          tone="amber"
                        />
                        <SegButton
                          active={mode === "block"}
                          onClick={() => setMode(t.slug, "block")}
                          label="Hide"
                          icon={<IconEyeOff size={12} />}
                          tone="rose"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function SegButton({
  active,
  onClick,
  label,
  icon,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
  tone: "green" | "amber" | "rose";
}) {
  const toneClass = active
    ? tone === "green"
      ? "bg-emerald-500 text-white"
      : tone === "amber"
        ? "bg-amber-500 text-white"
        : "bg-rose-500 text-white"
    : "opacity-50 hover:opacity-100";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-all ${toneClass}`}
      aria-pressed={active}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
