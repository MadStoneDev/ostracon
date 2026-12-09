"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconSearch, IconX } from "@tabler/icons-react";
import { Input } from "@/components/ui/input";

export default function UserSearchBar({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    router.push(query ? `/admin/users?q=${encodeURIComponent(query)}` : "/admin/users");
  };

  return (
    <form onSubmit={submit} role="search" className="relative w-full lg:max-w-md">
      <IconSearch
        size={18}
        stroke={1.5}
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-pencil"
      />
      <Input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Username or email…"
        aria-label="Username or email"
        inputMode="search"
        autoCapitalize="none"
        autoCorrect="off"
        className="pl-10 pr-12 [&::-webkit-search-cancel-button]:hidden"
      />
      {q && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            router.push("/admin/users");
          }}
          aria-label="Clear"
          className="press absolute right-0.5 top-px grid size-11 place-items-center rounded-pill text-pencil hover:text-ink"
        >
          <IconX size={18} stroke={1.5} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
