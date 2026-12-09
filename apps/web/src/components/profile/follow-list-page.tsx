import { notFound } from "next/navigation";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IconArrowLeft } from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/server";
import { getProfileHeader, listFollowPeople, FOLLOW_LIST_LIMIT } from "@/lib/server/profiles";
import { formatCount } from "@ostracon/shared/format-count";
import { Tabs } from "@/components/ui/tabs";
import FollowList from "@/components/profile/follow-list";

/**
 * Followers and following (Followers.dc.html): the two lists as route tabs
 * under the person's handle.
 */
export default async function FollowListPage({
  username,
  which,
}: {
  username: string;
  which: "followers" | "following";
}) {
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const header = await getProfileHeader(supabase, user?.id ?? null, username);
  if (!header) notFound();

  const people = await listFollowPeople(supabase, user?.id ?? null, header.id, which);
  const base = `/profile/${header.username}`;
  const handle = `@${header.username}`;
  const total = which === "followers" ? header.followersCount : header.followingCount;

  return (
    <div className="mx-auto flex w-full max-w-column flex-col">
      <header className="flex flex-col gap-2.5">
        <div className="flex items-center gap-1">
          <Link
            href={base}
            aria-label={`Back to ${handle}`}
            className="press -ml-2 grid size-11 place-items-center rounded-full text-ink hover:bg-sand"
          >
            <IconArrowLeft size={22} aria-hidden="true" />
          </Link>
          <h1 className="truncate font-reading text-h2 font-medium">{handle}</h1>
        </div>
        <Tabs
          ariaLabel="Followers and following"
          value={which}
          items={[
            {
              value: "followers",
              href: `${base}/followers`,
              label: `${formatCount(header.followersCount)} ${header.followersCount === 1 ? "follower" : "followers"}`,
            },
            {
              value: "following",
              href: `${base}/following`,
              label: `${formatCount(header.followingCount)} following`,
            },
          ]}
          className="px-2"
        />
      </header>
      <div className="pt-3">
        <FollowList
          people={people}
          emptyText={
            which === "followers"
              ? header.isOwn
                ? "No followers yet."
                : `No one follows ${handle} yet.`
              : header.isOwn
                ? "You don't follow anyone yet."
                : `${handle} doesn't follow anyone yet.`
          }
        />
        {total > FOLLOW_LIST_LIMIT && (
          <p className="py-4 text-center text-ui-sm text-pencil">
            Showing the {FOLLOW_LIST_LIMIT} most recent.
          </p>
        )}
      </div>
    </div>
  );
}
