"use client";

import { useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings/settings-ui";
import { unblockUser } from "@/actions/block-actions";
import { unmuteUser } from "@/actions/mute-actions";
import { toast } from "@/hooks/use-toast";

export type ListedPerson = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

/** Settings → Blocked & muted people, with Unblock and Unmute. */
export default function PeopleSettings({ blocked, muted }: { blocked: ListedPerson[]; muted: ListedPerson[] }) {
  return (
    <>
      <PeopleList
        title="Blocked"
        empty="You haven't blocked anyone."
        footer="Blocked people can't message you or see your posts, and you won't see theirs."
        people={blocked}
        actionLabel="Unblock"
        act={unblockUser}
        done={(h) => `Unblocked ${h}`}
      />
      <PeopleList
        title="Muted"
        empty="You haven't muted anyone."
        footer="You won't see posts from muted people. They aren't told."
        people={muted}
        actionLabel="Unmute"
        act={unmuteUser}
        done={(h) => `Unmuted ${h}`}
      />
    </>
  );
}

function PeopleList({
  title,
  empty,
  footer,
  people,
  actionLabel,
  act,
  done,
}: {
  title: string;
  empty: string;
  footer: string;
  people: ListedPerson[];
  actionLabel: string;
  act: (id: string) => Promise<{ success: boolean; error?: string }>;
  done: (handle: string) => string;
}) {
  const [list, setList] = useState(people);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (p: ListedPerson) => {
    setBusy(p.id);
    const res = await act(p.id);
    setBusy(null);
    if (!res.success) {
      toast({ title: res.error || "Couldn't do that. Try again.", variant: "destructive" });
      return;
    }
    setList((prev) => prev.filter((x) => x.id !== p.id));
    toast({ title: done(`@${p.username}`) });
  };

  return (
    <SettingsSection title={`${title} · ${list.length}`} id={`people-${title.toLowerCase()}`} footer={footer}>
      {list.length === 0 ? (
        <p className="px-4 py-4 text-ui text-pencil">{empty}</p>
      ) : (
        list.map((p) => (
          <div key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
            <Link href={`/profile/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar src={p.avatarUrl} name={p.username} size="md" />
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate text-ui-lg">{p.displayName?.trim() || `@${p.username}`}</span>
                {p.displayName?.trim() && <span className="truncate text-ui-xs text-pencil">@{p.username}</span>}
              </span>
            </Link>
            <Button variant="secondary" size="sm" onClick={() => run(p)} loading={busy === p.id}>
              {actionLabel}
            </Button>
          </div>
        ))
      )}
    </SettingsSection>
  );
}
