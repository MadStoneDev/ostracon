"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { SegmentedControl } from "@/components/ui/segmented-control";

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
    <div className="flex flex-col gap-[18px]">
      {!loaded ? (
        <p className="py-8 text-center text-ui text-pencil">Loading tags…</p>
      ) : grouped.length === 0 ? (
        <p className="py-8 text-center text-ui text-pencil">No sensitive tags set up yet.</p>
      ) : (
        grouped.map(({ cat, items }) => (
          <section key={cat} aria-labelledby={`tags-${cat}`} className="flex flex-col gap-2">
            <div className="mx-1">
              <h2 id={`tags-${cat}`} className="text-label uppercase text-pencil">
                {CATEGORY_LABELS[cat]}
              </h2>
              <p className="mt-0.5 text-ui-xs text-pencil">{CATEGORY_DESC[cat]}</p>
            </div>
            <ul className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
              {items.map((t) => (
                <li key={t.slug} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ui-lg">{t.tag}</div>
                    {t.description && <div className="truncate text-ui-xs text-pencil">{t.description}</div>}
                  </div>
                  <SegmentedControl<Mode>
                    size="sm"
                    ariaLabel={`${t.tag}: show, collapse or hide`}
                    value={modeFor(t.slug)}
                    onChange={(next) => setMode(t.slug, next)}
                    options={[
                      { value: "allow", label: "Show" },
                      { value: "mute", label: "Collapse" },
                      { value: "block", label: "Hide" },
                    ]}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
