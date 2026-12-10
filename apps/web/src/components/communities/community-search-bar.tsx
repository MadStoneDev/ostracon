"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconSearch, IconX } from "@tabler/icons-react";
import { connectHref, type ConnectTab, type ConnectTopic } from "@ostracon/shared/community-rules";

/** Connect's search field (Connect.dc.html). Keeps the tab and topic. */
export default function CommunitySearchBar({
  initialQuery,
  tab = "joined",
  topic = null,
}: {
  initialQuery: string;
  tab?: ConnectTab;
  topic?: ConnectTopic;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  const go = (q: string) => router.push(connectHref(tab, topic, q));

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(query.trim());
      }}
      className="flex h-11 items-center gap-2 rounded-field-lg border border-rule bg-sheet px-3.5 focus-within:border-coral-ink focus-within:ring-2 focus-within:ring-coral/50"
    >
      <IconSearch size={18} className="shrink-0 text-pencil" aria-hidden="true" />
      <label className="flex min-w-0 flex-1">
        <span className="sr-only">Search communities</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search communities"
          className="min-w-0 flex-1 bg-transparent text-ui-lg text-ink placeholder:text-pencil/80 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {query && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            go("");
          }}
          aria-label="Clear search"
          className="press tap-extend grid size-8 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink"
        >
          <IconX size={16} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
