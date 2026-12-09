import Link from "next/link";
import { IconMask } from "@tabler/icons-react";

import { formatTimestamp } from "@/lib/fragments";
import { ANONYMOUS_LABEL } from "@ostracon/shared/anonymous";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";

/**
 * A post's author line: avatar, @handle, time (a link to the post, which is
 * how keyboard users open it from the feed) and community. Anonymous posts
 * show "Anonymous" with a mask and no profile link; their author also sees
 * "Yours · only you see this".
 */
export function PostAuthor({
  postId,
  username,
  displayName = null,
  avatarUrl,
  timestamp,
  anonymous,
  isOwn,
  community,
  size = "feed",
}: {
  postId: string;
  username: string;
  /** Shown as "Name · @handle"; never for anonymous posts. */
  displayName?: string | null;
  avatarUrl: string | null;
  timestamp: string;
  anonymous: boolean;
  isOwn: boolean;
  community?: { name: string } | null;
  size?: "feed" | "page";
}) {
  const time = timestamp ? formatTimestamp(timestamp) : null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      {anonymous ? (
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-paper"
        >
          <IconMask size={20} />
        </span>
      ) : (
        <Link href={`/profile/${username}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
          <Avatar src={avatarUrl} name={username} size="md" />
        </Link>
      )}
      <div className="flex min-w-0 flex-col leading-tight">
        <span className="flex min-w-0 items-center gap-2">
          {anonymous ? (
            <span className="truncate text-ui font-semibold">{ANONYMOUS_LABEL}</span>
          ) : (
            <Link
              href={`/profile/${username}`}
              className="min-w-0 truncate text-ui hover:text-coral-ink"
            >
              {displayName?.trim() ? (
                <>
                  <span className="font-semibold">{displayName.trim()}</span>
                  <span className="text-pencil"> · @{username}</span>
                </>
              ) : (
                <span className="font-semibold">@{username}</span>
              )}
            </Link>
          )}
          {anonymous && isOwn && <Chip className="h-6 px-2">Yours · only you see this</Chip>}
        </span>
        <span className="truncate text-ui-xs text-pencil">
          {time &&
            (size === "feed" ? (
              <Link href={`/post/${postId}`} title={time.tooltip} className="hover:text-ink hover:underline">
                <time dateTime={timestamp}>{time.label}</time>
              </Link>
            ) : (
              <time dateTime={timestamp} title={time.tooltip}>
                {time.tooltip}
              </time>
            ))}
          {community?.name && (
            <>
              {" · in "}
              <Link href={`/connect/${community.name}`} className="hover:text-ink hover:underline">
                {community.name}
              </Link>
            </>
          )}
        </span>
      </div>
    </div>
  );
}
