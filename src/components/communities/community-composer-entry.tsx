"use client";

import Link from "next/link";
import { IconPencil } from "@tabler/icons-react";

import { useCurrentAccount } from "@/components/account/current-account";
import { Avatar } from "@/components/ui/avatar";

/**
 * "Post to [community]…" (Community.dc.html): opens the composer with the
 * community picked, and shows who you're posting as.
 */
export default function CommunityComposerEntry({
  communityId,
  communityName,
}: {
  communityId: string;
  communityName: string;
}) {
  const { account } = useCurrentAccount();
  return (
    <Link
      href={`/post/new?community=${encodeURIComponent(communityId)}`}
      className="press flex min-h-[52px] items-center gap-3 rounded-card border border-rule bg-sheet px-4 py-2 text-ui-lg text-pencil hover:bg-sand/50"
    >
      {account ? (
        <Avatar src={account.avatarUrl} name={account.username} size="sm" />
      ) : (
        <IconPencil size={20} aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate">Post to {communityName}…</span>
        {account && <span className="truncate text-ui-xs">Posting as @{account.username}</span>}
      </span>
    </Link>
  );
}
