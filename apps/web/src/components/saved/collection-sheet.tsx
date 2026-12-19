"use client";

import { useEffect, useState } from "react";
import { IconCheck, IconPlus } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { sendJson } from "@/lib/send-json";
import {
  COLLECTIONS_COPY,
  MAX_COLLECTION_NAME_LENGTH,
  collectionCountLabel,
  type Collection,
  type CollectionsList,
} from "@ostracon/shared/collections";

/**
 * Add to collection (Ostracon+): a post's menu opens this over the page. Tap
 * a collection to put the post in or take it out; adding a post saves it.
 */
export function CollectionSheet({
  postId,
  open,
  onOpenChange,
  onSaved,
}: {
  postId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The post is now in Saved (adding saves it). */
  onSaved?: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={COLLECTIONS_COPY.add} description={COLLECTIONS_COPY.private}>
        {/* Mounted only while open, so it always starts from what's saved. */}
        <Picker postId={postId} onSaved={onSaved} />
      </SheetContent>
    </Sheet>
  );
}

function Picker({ postId, onSaved }: { postId: string; onSaved?: () => void }) {
  const [collections, setCollections] = useState<Collection[] | null>(null);
  const [inside, setInside] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    sendJson<CollectionsList & { containing: string[] }>("GET", `/api/me/collections?post=${postId}`).then((res) => {
      if (!alive) return;
      if (!res.ok) return setError(res.error);
      setCollections(res.data.collections);
      setInside(new Set(res.data.containing));
    });
    return () => {
      alive = false;
    };
  }, [postId]);

  const toggle = async (id: string, on: boolean) => {
    setBusy(id);
    const res = await sendJson(on ? "PUT" : "DELETE", `/api/me/collections/${id}/posts/${postId}`);
    setBusy(null);
    if (!res.ok) {
      toast({ title: res.error, variant: "destructive" });
      return;
    }
    setInside((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
    setCollections((prev) => prev && prev.map((c) => (c.id === id ? { ...c, count: Math.max(0, c.count + (on ? 1 : -1)) } : c)));
    if (on) onSaved?.();
  };

  if (error) {
    return (
      <p role="alert" className="py-4 text-ui text-destructive">
        {error}
      </p>
    );
  }
  if (!collections) return <p className="py-4 text-ui text-pencil">Loading…</p>;

  return (
    <div className="flex flex-col gap-3">
      {collections.length > 0 && (
        <ul className="flex flex-col gap-1">
          {collections.map((c) => {
            const on = inside.has(c.id);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  disabled={busy !== null}
                  onClick={() => toggle(c.id, !on)}
                  className="press flex min-h-14 w-full items-center gap-3 rounded-field px-2 text-left hover:bg-sand disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-md border",
                      on ? "border-ink bg-ink text-paper" : "border-rule-strong",
                    )}
                  >
                    {on && <IconCheck size={16} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ui-lg">{c.name}</span>
                  <span className="text-ui-sm text-pencil">{collectionCountLabel(c.count)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <NewCollection
        onCreated={(c) => {
          setCollections((prev) => [...(prev ?? []), c]);
          void toggle(c.id, true);
        }}
      />
    </div>
  );
}

/** The dashed "New collection" button, which becomes a name box. */
export function NewCollection({ onCreated }: { onCreated: (collection: Collection) => void }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await sendJson<{ id: string; name: string }>("POST", "/api/me/collections", { name });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setName("");
    setNaming(false);
    onCreated({ ...res.data, count: 0, createdAt: new Date().toISOString() });
  };

  if (!naming) {
    return (
      <button
        type="button"
        onClick={() => setNaming(true)}
        className="press flex min-h-14 items-center justify-center gap-2 rounded-card border border-dashed border-rule-strong text-ui font-medium text-ink hover:bg-sand"
      >
        <IconPlus size={18} aria-hidden="true" />
        {COLLECTIONS_COPY.create}
      </button>
    );
  }
  return (
    <form onSubmit={create} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_COLLECTION_NAME_LENGTH}
          aria-label={COLLECTIONS_COPY.name}
          placeholder={COLLECTIONS_COPY.name}
          className="h-11 min-w-0 flex-1 rounded-field border border-rule-strong bg-sheet px-3 text-ui-lg text-ink placeholder:text-pencil focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
        />
        <Button type="submit" loading={busy} disabled={!name.trim()}>
          Create
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-ui-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
