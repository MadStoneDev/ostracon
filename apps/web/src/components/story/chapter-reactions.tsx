"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { setFragmentReaction } from "@/actions/fragment-actions";
import { applyViewerReaction, reactionAfterTap, type ReactionSummary } from "@ostracon/shared/reactions";
import { ReactionBar } from "@/components/ui/reaction-bar";
import { PostPeopleSheet } from "@/components/feed/post/post-people-sheet";
import { REACTIONS_TAB } from "@ostracon/shared/post-people";

/** The reaction bar under a chapter, in the reader (F.33). */
export default function ChapterReactions({
  chapterId,
  initial,
  allowed,
  signedIn,
  isSensitive = false,
  authorName = null,
}: {
  chapterId: string;
  initial: ReactionSummary;
  allowed: boolean;
  signedIn: boolean;
  /** The chapter is marked sensitive: Support and Relate only. */
  isSensitive?: boolean;
  authorName?: string | null;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [peopleTab, setPeopleTab] = useState<string | null>(null);

  const react = async (key: string) => {
    if (busy) return;
    if (!signedIn) {
      router.push("/auth");
      return;
    }
    const previous = summary;
    const next = reactionAfterTap(previous.viewerReaction, key);
    if (!allowed && next !== null) return;
    setSummary(applyViewerReaction(previous, next));
    setBusy(true);
    try {
      const result = await setFragmentReaction(chapterId, next);
      if (!result.success || !result.data) throw new Error(result.error);
      setSummary(result.data.reactions);
    } catch {
      setSummary(previous);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 border-t border-rule pt-2.5">
      <ReactionBar
        summary={summary}
        onReact={react}
        onPeople={signedIn ? () => setPeopleTab(REACTIONS_TAB) : undefined}
        allowed={allowed}
        isSensitive={isSensitive}
        authorName={authorName}
      />
      {signedIn && (
        <PostPeopleSheet
          postId={chapterId}
          open={peopleTab !== null}
          onOpenChange={(o) => !o && setPeopleTab(null)}
          initialTab={peopleTab ?? REACTIONS_TAB}
        />
      )}
    </div>
  );
}
