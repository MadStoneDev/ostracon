"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconX } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { toast } from "@/hooks/use-toast";
import { sendJson } from "@/lib/send-json";
import { COLLECTIONS_COPY, MAX_COLLECTION_NAME_LENGTH } from "@ostracon/shared/collections";

/** Rename and delete, on a collection's page (supporters only). */
export function CollectionControls({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await sendJson("PATCH", `/api/me/collections/${id}`, { name: value });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setEditing(false);
    router.refresh();
  };

  const remove = async () => {
    setBusy(true);
    const res = await sendJson("DELETE", `/api/me/collections/${id}`);
    setBusy(false);
    if (!res.ok) {
      toast({ title: res.error, variant: "destructive" });
      return;
    }
    router.replace("/profile/saved");
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-2">
      {editing ? (
        <form onSubmit={rename} className="flex flex-wrap gap-2">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={MAX_COLLECTION_NAME_LENGTH}
            aria-label={COLLECTIONS_COPY.name}
            className="h-11 min-w-0 flex-1 rounded-field border border-rule-strong bg-sheet px-3 text-ui-lg text-ink focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
          />
          <Button type="submit" loading={busy} disabled={!value.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            {COLLECTIONS_COPY.rename}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirm(true)}>
            {COLLECTIONS_COPY.deleteConfirm.confirm}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-ui-sm text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={COLLECTIONS_COPY.deleteConfirm.title}
        description={COLLECTIONS_COPY.deleteConfirm.body}
        confirmLabel={COLLECTIONS_COPY.deleteConfirm.confirm}
        variant="destructive"
        isLoading={busy}
        onConfirm={remove}
      />
    </div>
  );
}

/** Takes one post out of the collection (it stays saved). */
export function RemoveFromCollection({ id, postId, heading }: { id: string; postId: string; heading: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={`${COLLECTIONS_COPY.remove}: ${heading}`}
      title={COLLECTIONS_COPY.remove}
      onClick={async () => {
        setBusy(true);
        const res = await sendJson("DELETE", `/api/me/collections/${id}/posts/${postId}`);
        setBusy(false);
        if (res.ok) router.refresh();
        else toast({ title: res.error, variant: "destructive" });
      }}
      className="press m-1 grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink disabled:opacity-50"
    >
      <IconX size={18} aria-hidden="true" />
    </button>
  );
}
