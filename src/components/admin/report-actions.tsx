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
    <div className="mt-3 flex items-center gap-2 flex-wrap">
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note…"
        className="flex-1 min-w-[160px] px-2 py-1.5 text-xs rounded-md bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none"
        disabled={pending}
      />
      <button
        type="button"
        onClick={resolve}
        disabled={pending}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50"
      >
        <IconCheck size={12} />
        Resolve
      </button>
      {kind === "image" && canRemoveImage && (
        <button
          type="button"
          onClick={removeImage}
          disabled={pending}
          className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
        >
          <IconPhotoOff size={12} />
          Remove image
        </button>
      )}
      {postId && (
        <button
          type="button"
          onClick={deletePost}
          disabled={pending}
          className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
        >
          <IconTrash size={12} />
          Delete post
        </button>
      )}
    </div>
  );
}
