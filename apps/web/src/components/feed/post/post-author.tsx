import { personName } from "@ostracon/shared/display-name";
import Link from "next/link";
import { IconLock, IconMask } from "@tabler/icons-react";
import { visibilityDescription, visibilityLabel } from "@ostracon/shared/post-rules";

import { formatTimestamp } from "@/lib/fragments";
import { ANONYMOUS_LABEL } from "@ostracon/shared/anonymous";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { SensitiveMark } from "@/components/feed/post/sensitive-mark";

/**
 * A post's author line: avatar, @handle, then the meta line: time (a link to
 * the post, which is how keyboard users open it from the feed), "· in
 * <community>", a lock and who can see it when it isn't public
 * ("· Followers"), "· edited" (Feed.dc.html), and "· Sensitive" with a small
 * heart (F.33). Anonymous posts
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
  visibility = "public",
  edited = false,
  sensitive = false,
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
  /** Not public: a lock and who can see it. */
  visibility?: string | null;
  /** Its words changed after it went live. */
  edited?: boolean;
  /** Marked sensitive by the writer. */
  sensitive?: boolean;
  size?: "feed" | "page";
}) {
  const time = timestamp ? formatTimestamp(timestamp) : null;
  const limited = visibilityLabel(visibility);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      {anonymous ? (
        <span
          aria-hidden="true"
          className={cn("grid shrink-0 place-items-center rounded-full bg-ink text-paper", size === "feed" ? "size-9" : "size-10")}
        >
          <IconMask size={size === "feed" ? 18 : 20} />
        </span>
      ) : (
        <Link href={`/profile/${username}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
          {/* 36px in the feed (Feed.dc.html), as in the app. */}
          <Avatar src={avatarUrl} name={username} size="md" className={size === "feed" ? "size-9" : undefined} />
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
              <span className="font-semibold">{personName(displayName, username)}</span>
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
              <Link href={`/connect/${community.name}`} className="font-medium hover:text-ink hover:underline">
                {community.name}
              </Link>
            </>
          )}
          {limited && (
            <span title={visibilityDescription(visibility) ?? undefined}>
              {" · "}
              <IconLock size={13} aria-hidden="true" className="-mt-0.5 inline-block" />
              <span className="sr-only">{visibilityDescription(visibility)}</span>
              <span aria-hidden="true"> {limited}</span>
            </span>
          )}
          {edited && " · edited"}
          {sensitive && <SensitiveMark />}
        </span>
      </div>
    </div>
  );
}
