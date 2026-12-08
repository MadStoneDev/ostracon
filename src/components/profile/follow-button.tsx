"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";
import { followUser, unfollowUser } from "@/actions/follow-actions";
import { toast } from "@/hooks/use-toast";

/**
 * Follow / Following (Profile.dc.html, Followers.dc.html): ink when you
 * don't follow them ("Follow back" if they follow you), outlined once you
 * do. Calls onChange with +1 or -1 so a follower count can follow along.
 */
export default function FollowButton({
  userId,
  username,
  initialFollowing,
  followsYou = false,
  size = "md",
  onChange,
  className,
}: {
  userId: string;
  username: string;
  initialFollowing: boolean;
  followsYou?: boolean;
  size?: "md" | "sm";
  onChange?: (delta: 1 | -1) => void;
  className?: string;
}) {
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (busy) return;
    const next = !following;
    setBusy(true);
    setFollowing(next);
    onChange?.(next ? 1 : -1);
    const result = next ? await followUser(userId) : await unfollowUser(userId);
    if (!result.success) {
      setFollowing(!next);
      onChange?.(next ? -1 : 1);
      toast({ title: result.error ?? "Something went wrong", variant: "destructive" });
    }
    setBusy(false);
  };

  const label = following ? "Following" : followsYou ? "Follow back" : "Follow";
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={following}
      className={cn(
        "press inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-pill border font-sans font-medium transition-colors duration-160 ease-out disabled:opacity-60",
        size === "md" ? "h-11 px-5 text-ui-lg" : "tap-extend h-9 px-3.5 text-ui",
        following
          ? size === "md"
            ? "border-rule-strong bg-sheet text-ink hover:bg-sand"
            : "border-rule-strong bg-transparent text-pencil hover:bg-sand hover:text-ink"
          : "border-ink bg-ink text-paper hover:bg-ink/90",
        className,
      )}
    >
      {label}
      <span className="sr-only"> @{username}</span>
    </button>
  );
}
