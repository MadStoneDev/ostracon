"use client";

import Link from "next/link";
import { useTransition } from "react";
import { IconTrash, IconExternalLink, IconSettings } from "@tabler/icons-react";
import { deleteCommunityAsAdmin } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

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
      `Delete community "${community.display_name}"?\n\nEnter a reason (logged):`,
    );
    if (!reason) return;
    start(async () => {
      const res = await deleteCommunityAsAdmin(community.id, reason);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
    });
  };

  return (
    <li className="flex items-center gap-3 p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:border-primary/30 transition-colors">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold truncate">{community.display_name}</span>
          <span className="text-xs opacity-50">/connect/{community.name}</span>
          {community.is_nsfw && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
              NSFW
            </span>
          )}
        </div>
        {community.description && (
          <p className="mt-0.5 text-xs opacity-60 line-clamp-1">
            {community.description}
          </p>
        )}
        <div className="mt-1 text-xs opacity-50">
          {community.member_count ?? 0}{" "}
          {community.member_count === 1 ? "member" : "members"}
        </div>
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        <Link
          href={`/connect/${community.name}`}
          className="p-2 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          title="View community"
        >
          <IconExternalLink size={16} />
        </Link>
        <Link
          href={`/connect/${community.name}/settings`}
          className="p-2 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          title="Settings"
        >
          <IconSettings size={16} />
        </Link>
        {canDelete && (
          <button
            type="button"
            onClick={del}
            disabled={pending}
            className="p-2 rounded-md text-rose-600 hover:bg-rose-500/10 transition-colors disabled:opacity-50"
            title="Delete community"
          >
            <IconTrash size={16} />
          </button>
        )}
      </div>
    </li>
  );
}
