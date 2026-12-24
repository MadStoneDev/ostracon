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
import { isArchived } from "@ostracon/shared/post-rules";
import { deleteStoryConfirm, isChapterLive, managedChapterState, moveItem } from "@ostracon/shared/story-rules";

export type ManagedChapter = {
  id: string;
  title: string | null;
  chapter_position: number | null;
  is_draft: boolean;
  scheduled_for: string | null;
  published_at: string | null;
  deleted_at: string | null;
  visibility?: string | null;
};

/** The same states as the app's chapter list (packages/shared/src/story-rules.ts). */
function chapterState(c: ManagedChapter): string {
  return managedChapterState({ isRemoved: !!c.deleted_at, isDraft: c.is_draft, scheduledFor: c.scheduled_for, isArchived: isArchived(c.visibility) });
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
        <h2 className="font-reading text-xl font-semibold text-ink">Chapters</h2>
        <Link
          href={`/post/new?mode=story&story=${storyId}`}
          className="press inline-flex items-center gap-1.5 h-11 px-4 rounded-pill bg-coral text-on-coral text-ui font-semibold hover:bg-coral/90"
        >
          <IconPlus size={16} stroke={1.5} aria-hidden="true" />
          Add chapter
        </Link>
      </header>

      {chapters.length === 0 ? (
        <p className="text-ui text-pencil">No chapters yet.</p>
      ) : (
        <>
          <p className="text-ui-xs text-pencil" aria-live="polite">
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
                className={`flex items-center gap-2 p-3 rounded-card border bg-sheet text-ink transition-opacity duration-200 ease-out motion-reduce:transition-none ${
                  dragging === i
                    ? "opacity-50 border-coral-ink"
                    : "border-rule"
                }`}
              >
                <IconGripVertical size={18} stroke={1.5} className="shrink-0 text-pencil cursor-grab" aria-hidden />
                <div className="w-8 shrink-0 text-center text-ui font-semibold tabular-nums text-pencil">
                  {numbers.get(c.id) ?? "–"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{c.title || "Untitled chapter"}</div>
                  <div className="text-ui-xs text-pencil">{chapterState(c)}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void move(i, i - 1)}
                    disabled={i === 0 || saving}
                    aria-label={`Move "${c.title || "chapter"}" up`}
                    className="press size-11 grid place-content-center rounded-pill text-ink hover:bg-sand disabled:opacity-30"
                  >
                    <IconArrowUp size={18} stroke={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void move(i, i + 1)}
                    disabled={i === chapters.length - 1 || saving}
                    aria-label={`Move "${c.title || "chapter"}" down`}
                    className="press size-11 grid place-content-center rounded-pill text-ink hover:bg-sand disabled:opacity-30"
                  >
                    <IconArrowDown size={18} stroke={1.5} aria-hidden="true" />
                  </button>
                  {!c.deleted_at && !isArchived(c.visibility) && (
                    <Link
                      href={`/post/${c.id}/edit`}
                      aria-label={`Edit "${c.title || "chapter"}"`}
                      className="press size-11 grid place-content-center rounded-pill text-ink hover:bg-sand"
                    >
                      <IconPencil size={18} stroke={1.5} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {error && <p className="text-ui text-destructive">{error}</p>}

      <div className="mt-6 pt-4 border-t border-rule">
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="inline-flex items-center min-h-tap text-ui text-destructive hover:underline"
        >
          Delete story
        </button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={deleteStoryConfirm(storyTitle, chapters.length).title}
        description={deleteStoryConfirm(storyTitle, chapters.length).body}
        confirmLabel={deleteStoryConfirm(storyTitle, chapters.length).confirm}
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
