"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconBell, IconBellCheck } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { followStory } from "@/actions/story-actions";

/**
 * Follow a story to get a push when a new chapter goes live
 * (StoryContents.dc.html): coral "Follow story", or an outlined
 * "Following".
 */
export default function FollowStoryButton({
  storyId,
  initialFollowing,
  className,
}: {
  storyId: string;
  initialFollowing: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <span className={cn("inline-flex flex-col items-start", className)}>
      <button
        type="button"
        disabled={busy}
        aria-pressed={following}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await followStory(storyId, !following);
          if (result.success) {
            setFollowing(!!result.following);
            // The contents page's follower count.
            router.refresh();
          } else setError(result.error ?? "Something went wrong");
          setBusy(false);
        }}
        className={cn(
          "press inline-flex h-12 items-center gap-2 rounded-pill border px-[18px] text-ui-lg font-medium disabled:opacity-60",
          following
            ? "border-rule-strong bg-sheet text-ink hover:bg-sand"
            : "border-coral bg-coral text-on-coral hover:bg-coral/90",
        )}
      >
        {following ? <IconBellCheck size={18} aria-hidden="true" /> : <IconBell size={18} aria-hidden="true" />}
        {following ? "Following" : "Follow story"}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-ui-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
