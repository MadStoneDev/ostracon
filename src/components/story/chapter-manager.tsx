"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  IconArrowDown,
  IconArrowUp,
  IconGripVertical,
  IconPencil,
  IconPlus,
} from "@tabler/icons-react";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { deleteStory, reorderStoryChapters } from "@/actions/story-actions";
import { isChapterLive, moveItem } from "@/lib/story-rules";

export type ManagedChapter = {
  id: string;
  title: string | null;
  chapter_position: number | null;
  is_draft: boolean;
  published_at: string | null;
  deleted_at: string | null;
};

function chapterState(c: ManagedChapter): string {
  if (c.deleted_at) return "Removed by moderators";
  if (c.is_draft) return "Draft";
  if (c.published_at && new Date(c.published_at) > new Date()) {
    return `Scheduled for ${new Date(c.published_at).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    })}`;
  }
  return "Published";
}

/**
 * The author's chapter list: reorder by dragging or with the arrows (saved
 * straight away), edit, add a chapter, or delete the story.
 */
export default function ChapterManager({
  storyId,
  storyTitle,
  initialChapters,
}: {
  storyId: string;
  storyTitle: string;
  initialChapters: ManagedChapter[];
}) {
  const router = useRouter();
  const [chapters, setChapters] = useState(initialChapters);
  const [dragging, setDragging] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const move = async (from: number, to: number) => {
    const next = moveItem(chapters, from, to);
    if (next === chapters) return;
    const before = chapters;
    setChapters(next);
    setSaving(true);
    setError(null);
    const result = await reorderStoryChapters(
      storyId,
      next.map((c) => c.id),
    );
    setSaving(false);
    if (!result.success) {
      setChapters(before);
      setError(result.error ?? "Couldn't save the new order");
    } else {
      router.refresh();
    }
  };

  // Reader numbers: live chapters only, in the current order.
  let n = 0;
  const numbers = new Map<string, number>();
  for (const c of chapters) if (isChapterLive(c)) numbers.set(c.id, ++n);

  return (
    <section className="grid gap-3">
      <header className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-xl font-semibold">Chapters</h2>
        <Link
          href={`/post/new?mode=story&story=${storyId}`}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-primary text-light text-sm font-semibold"
        >
          <IconPlus size={16} stroke={1.5} />
          Add chapter
        </Link>
      </header>

      {chapters.length === 0 ? (
        <p className="text-sm opacity-60">No chapters yet.</p>
      ) : (
        <>
          <p className="text-xs opacity-60" aria-live="polite">
            {saving ? "Saving order…" : "Drag a chapter, or use the arrows, to change the order."}
          </p>
          <ol className="grid gap-2">
            {chapters.map((c, i) => (
              <li
                key={c.id}
                draggable
                onDragStart={(e) => {
                  setDragging(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging !== null) void move(dragging, i);
                  setDragging(null);
                }}
                onDragEnd={() => setDragging(null)}
                className={`flex items-center gap-2 p-3 rounded-2xl border bg-white dark:bg-neutral-900 transition-opacity ${
                  dragging === i
                    ? "opacity-50 border-primary"
                    : "border-neutral-200 dark:border-neutral-800"
                }`}
              >
                <IconGripVertical size={18} stroke={1.5} className="shrink-0 opacity-40 cursor-grab" aria-hidden />
                <div className="w-8 shrink-0 text-center text-sm font-semibold tabular-nums opacity-70">
                  {numbers.get(c.id) ?? "–"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{c.title || "Untitled chapter"}</div>
                  <div className="text-xs opacity-60">{chapterState(c)}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void move(i, i - 1)}
                    disabled={i === 0 || saving}
                    aria-label={`Move "${c.title || "chapter"}" up`}
                    className="w-10 h-10 grid place-content-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-30"
                  >
                    <IconArrowUp size={18} stroke={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void move(i, i + 1)}
                    disabled={i === chapters.length - 1 || saving}
                    aria-label={`Move "${c.title || "chapter"}" down`}
                    className="w-10 h-10 grid place-content-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-30"
                  >
                    <IconArrowDown size={18} stroke={1.5} />
                  </button>
                  {!c.deleted_at && (
                    <Link
                      href={`/post/${c.id}/edit`}
                      aria-label={`Edit "${c.title || "chapter"}"`}
                      className="w-10 h-10 grid place-content-center rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <IconPencil size={18} stroke={1.5} />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="mt-6 pt-4 border-t border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="text-sm text-red-600 hover:underline"
        >
          Delete story
        </button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this story?"
        description={`"${storyTitle}" and all ${chapters.length} of its chapters (with their comments) will be deleted. This can't be undone.`}
        confirmLabel="Delete story"
        variant="destructive"
        isLoading={deleting}
        onConfirm={async () => {
          setDeleting(true);
          const result = await deleteStory(storyId);
          setDeleting(false);
          if (result.success) {
            router.push("/profile");
            router.refresh();
          } else {
            setError(result.error ?? "Couldn't delete the story");
          }
        }}
      />
    </section>
  );
}
