"use client";

import { useState } from "react";
import Link from "next/link";
import { IconSquareRoundedPlus, IconTrash } from "@tabler/icons-react";

import {
  DRAFT_KIND_LABELS,
  draftContext,
  type DraftSummary,
  type DraftsPage,
} from "@ostracon/shared/profile-tabs";
import { formatTimeAgo } from "@ostracon/shared/format-time";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { toast } from "@/hooks/use-toast";

/**
 * The Drafts tab (your own profile only): posts and story chapters you
 * saved as drafts, kept on the server so they're the same on the web and in
 * the app. Opening one carries on with it in the composer; publishing or
 * deleting it takes it off this list.
 */
export default function DraftsFeed({ initial }: { initial: DraftsPage }) {
  const [drafts, setDrafts] = useState<DraftSummary[]>(initial.drafts);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<DraftSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadMore = async () => {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/me/drafts?cursor=${encodeURIComponent(cursor)}`);
      const body = (await res.json()) as DraftsPage & { error?: string };
      if (!res.ok) throw new Error(body.error || "Couldn't load more drafts.");
      setDrafts((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...body.drafts.filter((d) => !seen.has(d.id))];
      });
      setCursor(body.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load more drafts.");
    } finally {
      setLoading(false);
    }
  };

  const remove = async () => {
    if (!confirm) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/me/drafts/${confirm.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Couldn't delete that draft.");
      }
      setDrafts((prev) => prev.filter((d) => d.id !== confirm.id));
      toast({ title: "Draft deleted" });
      setConfirm(null);
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Couldn't delete that draft.", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  if (drafts.length === 0 && !cursor) {
    return (
      <div className="p-8 text-center">
        <p className="mb-1 text-ui-lg font-medium">No drafts</p>
        <p className="mb-4 text-ui text-pencil">
          Tap “Save draft” while writing and it waits here, on the web and in the app. Only you can see your drafts.
        </p>
        <Link
          href="/post/new"
          className="press my-4 inline-flex h-11 items-center justify-center gap-2 rounded-pill border border-rule-strong px-5 text-ui-lg text-ink hover:bg-sand"
        >
          <IconSquareRoundedPlus size={24} stroke={1.5} aria-hidden="true" />
          Start writing
        </Link>
      </div>
    );
  }

  return (
    <section aria-label="Your drafts" className="mt-3 pb-[70px]">
      <p className="px-1 pb-2 text-ui-sm text-pencil">Only you can see your drafts.</p>
      <ul className="flex flex-col gap-3">
        {drafts.map((d) => (
          <li key={d.id} className="flex items-start gap-2 rounded-card border border-rule bg-sheet p-4">
            <Link href={`/post/${d.id}/edit`} className="flex min-w-0 flex-1 flex-col gap-1 hover:text-coral-ink">
              <span className="truncate font-reading text-title font-medium">{d.title || "Untitled"}</span>
              <span className="text-ui-xs text-pencil">
                <span className="sr-only">{DRAFT_KIND_LABELS[d.kind]}: </span>
                {draftContext(d)} · Edited {formatTimeAgo(new Date(d.updatedAt))}
              </span>
              {d.excerpt && <span className="line-clamp-2 text-ui text-ink/80">{d.excerpt}</span>}
            </Link>
            <button
              type="button"
              onClick={() => setConfirm(d)}
              aria-label={`Delete draft ${d.title || "Untitled"}`}
              className="press tap-extend grid size-9 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-destructive"
            >
              <IconTrash size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <div className="py-4 text-center">
        {error && (
          <p role="alert" className="pb-2 text-ui text-destructive">
            {error}
          </p>
        )}
        {cursor && (
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="press h-11 rounded-pill bg-sand px-5 text-ui text-ink hover:bg-ink/10 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Load more"}
          </button>
        )}
      </div>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete this draft?"
        description="It's gone from the web and the app. This can't be undone."
        confirmLabel="Delete draft"
        variant="destructive"
        isLoading={deleting}
        onConfirm={remove}
      />
    </section>
  );
}
