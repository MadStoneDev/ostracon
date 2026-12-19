"use client";

import { useState } from "react";
import Link from "next/link";
import { IconBookmarkFilled, IconChevronRight } from "@tabler/icons-react";

import { NewCollection } from "@/components/saved/collection-sheet";
import { COLLECTIONS_COPY, collectionCountLabel, type CollectionsList } from "@ostracon/shared/collections";
import { PROFILE_COLOURS, PROFILE_COLOUR_IDS } from "@ostracon/shared/profile-colours";

/**
 * Collections at the top of Saved (PlusStories.dc.html): a row each, then
 * "New collection". Nothing at all for someone without Ostracon+ who never
 * had any; read-only once it has ended.
 */
export function CollectionsSection({ initial }: { initial: CollectionsList }) {
  const [collections, setCollections] = useState(initial.collections);
  const { readOnly } = initial;
  if (readOnly && collections.length === 0) return null;

  return (
    <section aria-labelledby="collections-heading" className="mb-8 flex flex-col gap-2">
      <h2 id="collections-heading" className="text-label uppercase text-pencil">
        {COLLECTIONS_COPY.title}
      </h2>
      <p className="text-ui-sm text-pencil">
        {readOnly ? COLLECTIONS_COPY.readOnly : collections.length ? COLLECTIONS_COPY.private : COLLECTIONS_COPY.none}
      </p>
      {collections.length > 0 && (
        <ul className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
          {collections.map((c, i) => {
            const scheme = PROFILE_COLOURS[PROFILE_COLOUR_IDS[i % PROFILE_COLOUR_IDS.length]];
            return (
              <li key={c.id}>
                <Link href={`/profile/saved/${c.id}`} className="flex min-h-[68px] items-center gap-3 px-4 py-2.5 hover:bg-paper/70">
                  <span
                    aria-hidden="true"
                    className="grid size-11 shrink-0 place-items-center rounded-field"
                    style={{ background: scheme.light, color: scheme.id === "ink" ? "#FDFCFA" : "#1F1D1B" }}
                  >
                    <IconBookmarkFilled size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-ui-lg font-medium">{c.name}</span>
                    <span className="text-ui-sm text-pencil">{collectionCountLabel(c.count)}</span>
                  </span>
                  <IconChevronRight size={18} className="shrink-0 text-pencil" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {!readOnly && <NewCollection onCreated={(c) => setCollections((prev) => [...prev, c])} />}
    </section>
  );
}
