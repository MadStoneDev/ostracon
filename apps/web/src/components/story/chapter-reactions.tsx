"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { setFragmentReaction } from "@/actions/fragment-actions";
import { applyViewerReaction, reactionAfterTap, type ReactionSummary } from "@ostracon/shared/reactions";
import { ReactionBar } from "@/components/ui/reaction-bar";

/** The Story reactions under a chapter, in the reader. */
export default function ChapterReactions({
  chapterId,
  initial,
  allowed,
  signedIn,
}: {
  chapterId: string;
  initial: ReactionSummary;
  allowed: boolean;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState(initial);
  const [busy, setBusy] = useState(false);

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

  return <ReactionBar summary={summary} onReact={react} allowed={allowed} variant="full" className="pt-2" />;
}
