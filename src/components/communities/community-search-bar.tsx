"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconSearch, IconX } from "@tabler/icons-react";

interface Props {
  initialQuery: string;
}

export default function CommunitySearchBar({ initialQuery }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q) router.push(`/connect?q=${encodeURIComponent(q)}`);
    else router.push(`/connect`);
  };

  return (
    <form onSubmit={submit} className="relative">
      <IconSearch
        size={16}
        className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none"
      />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search communities by name, description…"
        className="w-full pl-9 pr-9 py-2.5 text-sm rounded-full bg-neutral-100 dark:bg-neutral-900 border border-transparent focus:border-primary focus:outline-none transition-all"
      />
      {query && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            router.push("/connect");
          }}
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100"
        >
          <IconX size={14} />
        </button>
      )}
    </form>
  );
}
