"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconPhotoOff, IconTrash } from "@tabler/icons-react";
import {
  resolveReport,
  deletePostAsAdmin,
  resolveCommunityReport,
  removeFlaggedImage,
  type ReportKind,
} from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

interface Props {
  kind: ReportKind;
  id: string;
  postId?: string;
  /** Image flags: offer "Remove image" (deletes it from R2 and everywhere it's used). */
  canRemoveImage?: boolean;
  scope?: "site" | "community";
}

export default function ReportActions({
  kind,
  id,
  postId,
  canRemoveImage,
  scope = "site",
}: Props) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");

  const resolve = () =>
    start(async () => {
      const res =
        scope === "community" && (kind === "auto" || kind === "post")
          ? await resolveCommunityReport(kind, id, note || undefined)
          : await resolveReport(kind, id, note || undefined);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
    });

  const deletePost = () => {
    if (!postId) return;
    if (!confirm("Delete this post? This hides it site-wide.")) return;
    start(async () => {
      const res = await deletePostAsAdmin(postId, note || "admin delete");
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
    });
  };

  const removeImage = () => {
    if (
      !confirm(
        "Remove this image? It's deleted from storage and from every profile, photo, community and message using it. This can't be undone.",
      )
    ) {
      return;
    }
    start(async () => {
      const res = await removeFlaggedImage(id, note || undefined);
      if (res.success) toast({ title: "Image removed" });
      else toast({ title: res.error || "Failed", variant: "destructive" });
    });
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note…"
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
        Resolve
      </button>
      {kind === "image" && canRemoveImage && (
        <button
          type="button"
          onClick={removeImage}
          disabled={pending}
          className="press flex min-h-tap items-center gap-1.5 rounded-pill border border-coral-ink/60 bg-sheet px-4 text-ui font-semibold text-coral-ink hover:bg-paper disabled:opacity-50"
        >
          <IconPhotoOff size={16} stroke={1.5} aria-hidden="true" />
          Remove image
        </button>
      )}
      {postId && (
        <button
          type="button"
          onClick={deletePost}
          disabled={pending}
          className="press flex min-h-tap items-center gap-1.5 rounded-pill border border-coral-ink/60 bg-sheet px-4 text-ui font-semibold text-coral-ink hover:bg-paper disabled:opacity-50"
        >
          <IconTrash size={16} stroke={1.5} aria-hidden="true" />
          Delete post
        </button>
      )}
    </div>
  );
}
