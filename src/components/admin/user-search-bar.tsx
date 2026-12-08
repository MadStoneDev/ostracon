"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconSearch, IconX } from "@tabler/icons-react";

export default function UserSearchBar({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    router.push(query ? `/admin/users?q=${encodeURIComponent(query)}` : "/admin/users");
  };

  return (
    <form onSubmit={submit} className="relative max-w-md">
      <IconSearch
        size={16}
        className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none"
      />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Username or email…"
        inputMode="search"
        autoCapitalize="none"
        autoCorrect="off"
        className="w-full pl-9 pr-9 py-3 text-base md:text-sm rounded-full bg-neutral-100 dark:bg-neutral-900 border border-transparent focus:border-primary focus:outline-none transition-all"
      />
      {q && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            router.push("/admin/users");
          }}
          aria-label="Clear"
          className="absolute right-3 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100"
        >
          <IconX size={14} />
        </button>
      )}
    </form>
  );
}
