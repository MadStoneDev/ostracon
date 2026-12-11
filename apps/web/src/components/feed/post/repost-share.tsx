"use client";

import * as React from "react";
import Link from "next/link";
import { IconPencil, IconRepeat, IconShare2 } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { postShareUrl, repostActionLabel } from "@ostracon/shared/post-rules";

/**
 * The repost and share icon buttons under a post (Feed.dc.html). Repost
 * opens Repost (or Undo repost) / Quote post / Cancel; your own posts can
 * be quoted, not reposted. Writes go through PUT/DELETE
 * /api/posts/:id/repost. Share uses the browser's share sheet where there
 * is one, otherwise copies the post's ostracon.app link.
 */
export function RepostShare({
  postId,
  canRepost,
  isOwn,
  reposted,
  count = 0,
  onRepostedChange,
  onShowReposts,
}: {
  postId: string;
  /** Public, named, reposts allowed. */
  canRepost: boolean;
  isOwn: boolean;
  reposted: boolean;
  /** How many reposted it (shown by the button, as in the app). */
  count?: number;
  onRepostedChange?: (reposted: boolean) => void;
  /** Opens the people sheet on Reposts. */
  onShowReposts?: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [on, setOn] = React.useState(reposted);
  const [busy, setBusy] = React.useState(false);
  // The card's copy changed (a refresh, another tab): follow it.
  const [seen, setSeen] = React.useState(reposted);
  if (seen !== reposted) {
    setSeen(reposted);
    setOn(reposted);
  }

  // The count follows your own repost at once (it was counted with the
  // repost state the card started with).
  const [countedReposted] = React.useState(reposted);
  const shownCount = Math.max(0, count + (on ? 1 : 0) - (countedReposted ? 1 : 0));

  const toggle = async () => {
    const next = !on;
    setOpen(false);
    setOn(next);
    setBusy(true);
    try {
      const res = await fetch(`/api/posts/${postId}/repost`, { method: next ? "PUT" : "DELETE", credentials: "same-origin" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || "Couldn't repost that");
      setOn(!!body?.reposted);
      onRepostedChange?.(!!body?.reposted);
      toast({ title: body?.reposted ? "Reposted" : "Repost undone" });
    } catch (error) {
      setOn(!next);
      toast({ title: error instanceof Error ? error.message : "Couldn't repost that", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const url = postShareUrl(postId);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ url });
        return;
      } catch (error) {
        // Closed without sharing: nothing to do.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied" });
    } catch {
      toast({ title: url, description: "Copy this link to share the post." });
    }
  };

  const iconButton =
    "press tap-extend grid size-10 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink disabled:opacity-50";

  return (
    <div className="ml-auto flex items-center gap-0.5">
      {canRepost && (
        <button
          type="button"
          aria-label={on ? "Reposted. Repost options" : "Repost"}
          aria-pressed={on}
          aria-haspopup="dialog"
          disabled={busy}
          onClick={() => setOpen(true)}
          className={cn(iconButton, on && "text-coral-ink hover:text-coral-ink")}
        >
          <IconRepeat size={18} aria-hidden="true" />
        </button>
      )}
      {canRepost && shownCount > 0 && (
        <button
          type="button"
          onClick={onShowReposts}
          disabled={!onShowReposts}
          aria-label={`${shownCount} ${shownCount === 1 ? "repost" : "reposts"}. See who reposted`}
          className={cn(
            "tap-extend -ml-1.5 mr-1 min-h-8 rounded-pill text-ui-xs tabular-nums hover:text-ink disabled:cursor-default",
            on ? "text-coral-ink" : "text-pencil",
          )}
        >
          {shownCount}
        </button>
      )}
      <button type="button" aria-label="Share" onClick={() => void share()} className={iconButton}>
        <IconShare2 size={18} aria-hidden="true" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="Repost" hideTitle>
          <div className="flex flex-col gap-1">
            {!isOwn && (
              <button
                type="button"
                onClick={() => void toggle()}
                className="flex h-[52px] items-center gap-3 rounded-[12px] px-3 text-left text-ui-lg hover:bg-sand"
              >
                <IconRepeat size={20} aria-hidden="true" />
                {repostActionLabel(on)}
              </button>
            )}
            <Link
              href={`/post/new?quote=${postId}`}
              onClick={() => setOpen(false)}
              className="flex h-[52px] items-center gap-3 rounded-[12px] px-3 text-ui-lg no-underline hover:bg-sand"
            >
              <IconPencil size={20} aria-hidden="true" />
              Quote post
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-1 h-12 rounded-pill text-ui-lg font-medium text-pencil hover:bg-sand"
            >
              Cancel
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
