"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TAG_CATEGORY_DESC,
  TAG_CATEGORY_LABELS,
  TAG_CATEGORY_ORDER,
  TAG_FILTERS,
  TAG_MODE_OPTIONS,
  addTagError,
  otherFilteredTags,
  tagModeFor,
  tagSlug,
  withTagMode,
  type TagCategory,
  type TagMode,
} from "@ostracon/shared/tag-filters";

type SensitiveTag = {
  slug: string;
  tag: string;
  category: TagCategory;
  description: string | null;
};

interface Props {
  blocklist: string[];
  mutelist: string[];
  onChange: (blocklist: string[], mutelist: string[]) => void;
}

/**
 * Settings › Blocked & muted tags: the sensitive tags by category, then any
 * other tag typed in ("Other tags"), each Show / Collapse / Hide. The same
 * words and settings keys as the app (packages/shared/src/tag-filters.ts).
 */
export default function ContentTagFilters({ blocklist, mutelist, onChange }: Props) {
  const [tags, setTags] = useState<SensitiveTag[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [addMode, setAddMode] = useState<Exclude<TagMode, "allow">>("block");
  const [error, setError] = useState<string | null>(null);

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
              !!t.slug && !!t.tag && !!t.category && (TAG_CATEGORY_ORDER as readonly string[]).includes(t.category),
          ),
        );
        setLoaded(true);
      });
  }, []);

  const setMode = (slug: string, next: TagMode) => {
    const lists = withTagMode(slug, next, blocklist, mutelist);
    onChange(lists.blocklist, lists.mutelist);
  };

  const add = () => {
    const problem = addTagError(text, blocklist, mutelist);
    if (problem) {
      setError(problem);
      return;
    }
    setMode(tagSlug(text), addMode);
    setText("");
    setError(null);
  };

  const grouped = TAG_CATEGORY_ORDER.map((cat) => ({
    cat,
    items: tags.filter((t) => t.category === cat),
  })).filter((g) => g.items.length > 0);
  const others = loaded ? otherFilteredTags(new Set(tags.map((t) => t.slug)), blocklist, mutelist) : [];

  const modeControl = (slug: string, label: string) => (
    <SegmentedControl<TagMode>
      size="sm"
      ariaLabel={TAG_FILTERS.modeAria(label)}
      value={tagModeFor(slug, blocklist, mutelist)}
      onChange={(next) => setMode(slug, next)}
      options={TAG_MODE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
    />
  );

  return (
    <div className="flex flex-col gap-[18px]">
      {!loaded ? (
        <p className="py-8 text-center text-ui text-pencil">{TAG_FILTERS.loading}</p>
      ) : grouped.length === 0 ? (
        <p className="py-8 text-center text-ui text-pencil">{TAG_FILTERS.noSensitive}</p>
      ) : (
        grouped.map(({ cat, items }) => (
          <section key={cat} aria-labelledby={`tags-${cat}`} className="flex flex-col gap-2">
            <div className="mx-1">
              <h2 id={`tags-${cat}`} className="text-label uppercase text-pencil">
                {TAG_CATEGORY_LABELS[cat]}
              </h2>
              <p className="mt-0.5 text-ui-xs text-pencil">{TAG_CATEGORY_DESC[cat]}</p>
            </div>
            <ul className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
              {items.map((t) => (
                <li key={t.slug} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ui-lg">{t.tag}</div>
                    {t.description && <div className="truncate text-ui-xs text-pencil">{t.description}</div>}
                  </div>
                  {modeControl(t.slug, t.tag)}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <section aria-labelledby="tags-other" className="flex flex-col gap-2">
        <div className="mx-1">
          <h2 id="tags-other" className="text-label uppercase text-pencil">
            {TAG_FILTERS.otherTitle}
          </h2>
          <p className="mt-0.5 text-ui-xs text-pencil">{TAG_FILTERS.otherDesc}</p>
        </div>
        <div className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
          <form
            className="flex flex-col gap-2 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <label htmlFor="add-tag" className="text-ui font-medium">
              {TAG_FILTERS.addLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="add-tag"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                placeholder={TAG_FILTERS.addPlaceholder}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
                invalid={!!error}
                aria-describedby={error ? "add-tag-error" : undefined}
                className="h-11 min-w-0 flex-1 basis-40"
              />
              <SegmentedControl<Exclude<TagMode, "allow">>
                size="sm"
                ariaLabel="Collapse or hide"
                value={addMode}
                onChange={setAddMode}
                options={TAG_MODE_OPTIONS.filter((o) => o.value !== "allow").map((o) => ({
                  value: o.value as Exclude<TagMode, "allow">,
                  label: o.label,
                }))}
              />
              <Button type="submit" size="sm">
                {TAG_FILTERS.add}
              </Button>
            </div>
            {error && (
              <p id="add-tag-error" role="alert" className="text-ui-xs text-destructive">
                {error}
              </p>
            )}
          </form>
          {others.length === 0 ? (
            <p className="px-4 py-3 text-ui text-pencil">{TAG_FILTERS.none}</p>
          ) : (
            others.map((slug) => (
              <div key={slug} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5">
                <div className="min-w-0 flex-1 truncate text-ui-lg">#{slug}</div>
                {modeControl(slug, `#${slug}`)}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
