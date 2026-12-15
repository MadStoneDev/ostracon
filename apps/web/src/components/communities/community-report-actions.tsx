"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconTrash } from "@tabler/icons-react";
import { toast } from "@/hooks/use-toast";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import {
  removeCommunityCommentAction,
  removeCommunityPostAction,
  resolveCommunityReportAction,
} from "@/actions/community-moderation-actions";
import { COMMUNITY_MOD_TEXT, type CommunityReport } from "@ostracon/shared/community-admin";

/**
 * Resolve a report in a community's queue, or remove the post or comment it
 * is about (F.28; the app's Reports screen offers the same).
 */
export function CommunityReportActions({ communityName, report }: { communityName: string; report: CommunityReport }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const isComment = !!report.commentId;
  const copy = isComment ? COMMUNITY_MOD_TEXT.removeCommentConfirm : COMMUNITY_MOD_TEXT.removePostConfirm;

  const resolve = () =>
    start(async () => {
      const res = await resolveCommunityReportAction(communityName, report.kind, report.id, note || undefined);
      toast({ title: res.success ? COMMUNITY_MOD_TEXT.resolved : res.error || "Failed", variant: res.success ? undefined : "destructive" });
    });

  const remove = () =>
    start(async () => {
      const res = isComment
        ? await removeCommunityCommentAction(communityName, report.commentId!, note || undefined)
        : await removeCommunityPostAction(communityName, report.postId, note || undefined);
      toast({ title: res.success ? copy.done : res.error || "Failed", variant: res.success ? undefined : "destructive" });
    });

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={COMMUNITY_MOD_TEXT.notePlaceholder}
        aria-label="Note"
        className="h-11 min-w-[160px] flex-1 rounded-field border border-rule-strong bg-sheet px-3 text-ui text-ink placeholder:text-pencil/80 focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
        disabled={pending}
      />
      <button
        type="button"
        onClick={resolve}
        disabled={pending}
        className="press flex min-h-tap items-center gap-1.5 rounded-pill bg-ink px-4 text-ui font-semibold text-paper hover:bg-ink/90 disabled:opacity-50"
      >
        <IconCheck size={16} stroke={1.5} aria-hidden="true" />
        {COMMUNITY_MOD_TEXT.resolve}
      </button>
      <button
        type="button"
        onClick={() => setConfirm(true)}
        disabled={pending}
        className="press flex min-h-tap items-center gap-1.5 rounded-pill border border-coral-ink/60 bg-sheet px-4 text-ui font-semibold text-coral-ink hover:bg-paper disabled:opacity-50"
      >
        <IconTrash size={16} stroke={1.5} aria-hidden="true" />
        {isComment ? COMMUNITY_MOD_TEXT.removeComment : COMMUNITY_MOD_TEXT.removePost}
      </button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={copy.title}
        description={copy.body}
        confirmLabel={copy.confirm}
        variant="destructive"
        onConfirm={remove}
      />
    </div>
  );
}
