"use client";

import { useState } from "react";
import { IconBell, IconBellCheck } from "@tabler/icons-react";
import { followStory } from "@/actions/story-actions";

/** Follow a story to get a push when a new chapter goes live. */
export default function FollowStoryButton({
  storyId,
  initialFollowing,
}: {
  storyId: string;
  initialFollowing: boolean;
}) {
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        disabled={busy}
        aria-pressed={following}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await followStory(storyId, !following);
          if (result.success) setFollowing(!!result.following);
          else setError(result.error ?? "Something went wrong");
          setBusy(false);
        }}
        className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-sm font-semibold border transition-colors disabled:opacity-50 ${
          following
            ? "border-primary bg-primary/10 text-primary"
            : "border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        }`}
      >
        {following ? <IconBellCheck size={16} stroke={1.5} /> : <IconBell size={16} stroke={1.5} />}
        {following ? "Following story" : "Follow story"}
      </button>
      {error && <span className="mt-1 text-xs text-red-600">{error}</span>}
    </span>
  );
}
