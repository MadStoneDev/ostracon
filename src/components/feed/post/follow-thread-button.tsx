"use client";

import { useState } from "react";
import { IconBell, IconBellCheck } from "@tabler/icons-react";
import { setStoryFollow } from "@/actions/series-actions";

/** Follow a quick thread to get a push when the next part is posted. */
export default function FollowThreadButton({
  authorId,
  slug,
  initialFollowing,
}: {
  authorId: string;
  slug: string;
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
          const result = await setStoryFollow(authorId, slug, !following);
          if (result.success) setFollowing(!!result.following);
          else setError(result.error ?? "Something went wrong");
          setBusy(false);
        }}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-50 ${
          following
            ? "border-primary bg-primary/10 text-primary"
            : "border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        }`}
      >
        {following ? <IconBellCheck size={14} /> : <IconBell size={14} />}
        {following ? "Following thread" : "Follow thread"}
      </button>
      {error && <span className="mt-1 text-xs text-red-600">{error}</span>}
    </span>
  );
}
