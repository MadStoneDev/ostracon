"use client";

import { useState, useTransition } from "react";
import UserAvatar from "@/components/ui/user-avatar";
import { IconCheck, IconX } from "@tabler/icons-react";
import {
  acceptMessageRequest,
  declineMessageRequest,
} from "@/actions/conversation-actions";
import { toast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";

type UserType = { id: string; username: string; avatar_url: string | null };

interface Props {
  conversationId: string;
  participants: UserType[];
  preview: string;
  createdAt: string | null;
}

export default function RequestItem({
  conversationId,
  participants,
  preview,
  createdAt,
}: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [resolved, setResolved] = useState(false);

  const other = participants[0];

  const accept = () =>
    start(async () => {
      const res = await acceptMessageRequest(conversationId);
      if (!res.success) {
        toast({ title: res.error || "Failed", variant: "destructive" });
        return;
      }
      setResolved(true);
      router.push(`/messages/${conversationId}`);
      router.refresh();
    });

  const decline = () => {
    if (!confirm("Decline and delete this request?")) return;
    start(async () => {
      const res = await declineMessageRequest(conversationId);
      if (!res.success) {
        toast({ title: res.error || "Failed", variant: "destructive" });
        return;
      }
      setResolved(true);
      router.refresh();
    });
  };

  if (resolved) return null;

  return (
    <div className="px-4 py-3 border-b border-dark/5 dark:border-light/5 flex items-start gap-3">
      <UserAvatar
        username={other?.username || ""}
        avatar_url={other?.avatar_url || ""}
        avatarSize="w-11 h-11"
        textSize="text-base"
      />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm truncate">
            @{other?.username ?? "unknown"}
          </span>
          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
            Request
          </span>
          {createdAt && (
            <span className="text-xs opacity-50 ml-auto">
              {new Date(createdAt).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </span>
          )}
        </div>

        <p className="mt-1 text-sm opacity-80 line-clamp-2">
          {preview || <span className="italic opacity-60">(no preview)</span>}
        </p>

        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={accept}
            disabled={pending}
            className="flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-full bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-50 transition-colors"
          >
            <IconCheck size={12} />
            Accept
          </button>
          <button
            type="button"
            onClick={decline}
            disabled={pending}
            className="flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-full bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 disabled:opacity-50 transition-colors"
          >
            <IconX size={12} />
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
