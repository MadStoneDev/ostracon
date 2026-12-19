"use client";

import { useMemo, useState } from "react";
import { bioPlainText } from "@ostracon/shared/bio";
import Link from "next/link";
import { IconSearch } from "@tabler/icons-react";

import type { FollowListPerson } from "@/lib/server/profiles";
import { Avatar } from "@/components/ui/avatar";
import { SupporterBadge, VerifiedBadge } from "@/components/ui/badges";
import FollowButton from "@/components/profile/follow-button";
import { personName } from "@ostracon/shared/display-name";
import { personSubtitle } from "@ostracon/shared/profile-copy";

/**
 * A followers or following list (Followers.dc.html): search, then each
 * person with their badges, handle and bio, and a Follow / Following button.
 */
export default function FollowList({
  people,
  emptyText,
}: {
  people: FollowListPerson[];
  emptyText: string;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().replace(/^@/, "").toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) =>
        p.username.toLowerCase().includes(q) ||
        (p.display_name ?? "").toLowerCase().includes(q) ||
        bioPlainText(p.bio).toLowerCase().includes(q),
    );
  }, [people, query]);

  return (
    <div className="flex flex-col gap-1">
      <label className="mb-2 flex h-11 items-center gap-2 rounded-field-lg border border-rule bg-sheet px-3.5 focus-within:border-coral-ink focus-within:ring-2 focus-within:ring-coral/50">
        <IconSearch size={18} className="shrink-0 text-pencil" aria-hidden="true" />
        <span className="sr-only">Search people</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search people"
          className="min-w-0 flex-1 bg-transparent text-ui-lg text-ink placeholder:text-pencil/80 focus:outline-none"
        />
      </label>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-ui text-pencil" role="status">
          {people.length === 0 ? emptyText : `No one matches “${query.trim()}”.`}
        </p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((p) => {
            return (
              <li key={p.id} className="flex min-h-16 items-center gap-3 border-b border-sand px-1 py-2">
                <Link href={`/profile/${p.username}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
                  <Avatar src={p.avatar_url} name={p.username} size="md" className="size-11" />
                </Link>
                <Link href={`/profile/${p.username}`} className="flex min-w-0 flex-1 flex-col gap-0.5 hover:text-coral-ink">
                  <span className="flex min-w-0 items-center gap-1.5 text-ui-lg font-medium">
                    <span className="truncate">{personName(p.display_name, p.username)}</span>
                    {p.supporter && <SupporterBadge colour={p.profileColour} size={18} />}
                    {p.is_verified && <VerifiedBadge size={18} />}
                  </span>
                  <span className="truncate text-ui-sm text-pencil">{personSubtitle(p.username, bioPlainText(p.bio))}</span>
                </Link>
                {!p.isViewer && (
                  <FollowButton
                    userId={p.id}
                    username={p.username}
                    initialFollowing={p.viewerFollows}
                    followsYou={p.followsYou}
                    size="sm"
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
