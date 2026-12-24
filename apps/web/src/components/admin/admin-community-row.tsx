"use client";

import Link from "next/link";
import { useTransition } from "react";
import { IconTrash, IconExternalLink, IconSettings } from "@tabler/icons-react";
import { deleteCommunityAsAdmin } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";
import { Pill } from "@/components/admin/admin-ui";

interface Community {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  is_nsfw: boolean | null;
  member_count: number | null;
  created_at: string | null;
}

export default function AdminCommunityRow({
  community,
  canDelete,
}: {
  community: Community;
  canDelete: boolean;
}) {
  const [pending, start] = useTransition();

  const del = () => {
    const reason = prompt(
      `Delete community "${community.display_name}"?\n\n${COMMUNITY_MOD_TEXT.deleteBody}\n\nEnter a reason (logged):`,
    );
    if (!reason) return;
    start(async () => {
      const res = await deleteCommunityAsAdmin(community.id, reason);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
    });
  };

  const iconLink =
    "press grid size-11 place-items-center rounded-pill text-pencil hover:bg-sand hover:text-ink";

  return (
    <li className="flex items-center gap-2 py-2.5 pl-4 pr-2">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-ui-lg font-medium text-ink">{community.display_name}</span>
          <span className="text-ui-sm text-pencil">/connect/{community.name}</span>
          {community.is_nsfw && <Pill tone="due">NSFW</Pill>}
        </div>
        {community.description && (
          <p className="line-clamp-1 text-ui-sm text-pencil">
            {community.description}
          </p>
        )}
        <div className="text-ui-xs tabular-nums text-pencil">
          {community.member_count ?? 0}{" "}
          {community.member_count === 1 ? "member" : "members"}
        </div>
      </div>

      <div className="flex shrink-0 items-center">
        <Link
          href={`/connect/${community.name}`}
          className={iconLink}
          title="View community"
          aria-label="View community"
        >
          <IconExternalLink size={20} stroke={1.5} aria-hidden="true" />
        </Link>
        <Link
          href={`/connect/${community.name}/settings`}
          className={iconLink}
          title="Settings"
          aria-label="Settings"
        >
          <IconSettings size={20} stroke={1.5} aria-hidden="true" />
        </Link>
        {canDelete && (
          <button
            type="button"
            onClick={del}
            disabled={pending}
            className="press grid size-11 place-items-center rounded-pill text-coral-ink hover:bg-paper disabled:opacity-50"
            title="Delete community"
            aria-label="Delete community"
          >
            <IconTrash size={20} stroke={1.5} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}
