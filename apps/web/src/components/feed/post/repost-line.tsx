import Link from "next/link";
import { IconRepeat } from "@tabler/icons-react";
import { personName } from "@ostracon/shared/display-name";
import { repostedByLine } from "@ostracon/shared/post-rules";
import type { FeedReposter } from "@ostracon/shared/feeds";

/** "Juno reposted" above a post in Following (Feed.dc.html). */
export function RepostLine({ reposter, viewerId }: { reposter: FeedReposter; viewerId?: string | null }) {
  const isYou = !!viewerId && reposter.id === viewerId;
  const name = personName(reposter.displayName, reposter.username);
  return (
    <p className="-mb-1 flex items-center gap-1.5 text-ui-xs text-pencil">
      <IconRepeat size={14} aria-hidden="true" />
      {isYou ? (
        repostedByLine(name, true)
      ) : (
        <Link href={`/profile/${reposter.username}`} className="hover:text-ink hover:underline">
          {repostedByLine(name)}
        </Link>
      )}
    </p>
  );
}
