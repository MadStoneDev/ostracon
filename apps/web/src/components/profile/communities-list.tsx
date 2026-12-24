import Link from "next/link";

import type { ProfileCommunity } from "@/lib/server/profiles";
import { memberCountLabel } from "@ostracon/shared/community-rules";
import { communitiesEmpty } from "@ostracon/shared/profile-copy";
import { Avatar } from "@/components/ui/avatar";
import { NsfwChip } from "@/components/ui/chip";

/** A profile's communities (/profile/:username/communities, F.39): the ones they're in. */
export default function CommunitiesList({
  communities,
  isOwnProfile,
  username,
}: {
  communities: ProfileCommunity[];
  isOwnProfile: boolean;
  username: string;
}) {
  if (communities.length === 0) {
    return (
      <p className="py-8 text-center text-ui text-pencil">
        {isOwnProfile ? (
          <>
            {communitiesEmpty(true, username).title}.{" "}
            <Link href="/connect?tab=discover" className="text-coral-ink hover:underline">
              {communitiesEmpty(true, username).action}
            </Link>
          </>
        ) : (
          `${communitiesEmpty(false, username).title}.`
        )}
      </p>
    );
  }
  return (
    <ul className="flex flex-col">
      {communities.map((c) => (
        <li key={c.id}>
          <Link
            href={`/connect/${c.name}`}
            className="flex min-h-[72px] items-center gap-3 border-b border-sand px-1 py-2.5 hover:bg-sand/50"
          >
            <Avatar src={c.avatar_url} name={c.display_name} size="lg" shape="community" className="size-12" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-ui-lg font-semibold">
                <span className="truncate">{c.display_name}</span>
                {c.is_nsfw && <NsfwChip className="h-5 px-2 text-[11px]" />}
              </span>
              {c.description && <span className="truncate text-ui-sm text-pencil">{c.description}</span>}
              <span className="text-ui-xs text-pencil">
                {memberCountLabel(c.member_count)}
                {c.role === "admin" ? " · admin" : c.role === "moderator" ? " · moderator" : ""}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
