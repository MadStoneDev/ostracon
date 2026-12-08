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
        className={`press tap-extend inline-flex items-center gap-1.5 h-9 px-3 rounded-pill text-ui-xs font-semibold border disabled:opacity-50 ${
          following
            ? "border-coral bg-coral-tint text-ink"
            : "border-rule-strong text-ink hover:bg-sand"
        }`}
      >
        {following ? <IconBellCheck size={14} stroke={1.5} aria-hidden="true" /> : <IconBell size={14} stroke={1.5} aria-hidden="true" />}
        {following ? "Following thread" : "Follow thread"}
      </button>
      {error && <span className="mt-1 text-ui-xs text-destructive">{error}</span>}
    </span>
  );
}
