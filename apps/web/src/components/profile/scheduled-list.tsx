"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconCalendarClock, IconDots, IconPencil, IconX } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { fromLocalInput, toLocalInput } from "@/lib/local-time";
import { sendJson } from "@/lib/send-json";
import { draftContext } from "@ostracon/shared/profile-tabs";
import {
  SCHEDULED_COPY,
  scheduledTimeLabel,
  type ScheduledPage,
  type ScheduledPost,
} from "@ostracon/shared/scheduled";

/** Your own clock and language are only known in the browser. */
function useHydrated() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/**
 * Scheduled, at the top of Drafts (PlusSchedule.dc.html): every post,
 * thread and chapter waiting to go up, soonest first, to edit, move to
 * another time or cancel. Not shown when there's nothing waiting. Someone
 * whose Ostracon+ has ended can still edit and cancel; picking a new time
 * is refused by the server.
 */
export default function ScheduledList({ initial }: { initial: ScheduledPage }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [posts, setPosts] = useState(initial.scheduled);
  const [total, setTotal] = useState(initial.total);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState<ScheduledPost | null>(null);
  const [cancelling, setCancelling] = useState<ScheduledPost | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    const res = await sendJson<ScheduledPage>("GET", `/api/me/scheduled?cursor=${encodeURIComponent(cursor)}`);
    setLoading(false);
    if (!res.ok) {
      toast({ title: res.error, variant: "destructive" });
      return;
    }
    setPosts((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      return [...prev, ...res.data.scheduled.filter((p) => !seen.has(p.id))];
    });
    setCursor(res.data.nextCursor);
  };

  const cancel = async () => {
    if (!cancelling) return;
    setBusy(true);
    const res = await sendJson("PATCH", `/api/posts/${cancelling.id}`, {
      isDraft: true,
      scheduledFor: null,
      revision: cancelling.revision,
    });
    setBusy(false);
    toast(res.ok ? { title: SCHEDULED_COPY.cancelled } : { title: res.error, variant: "destructive" });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== cancelling.id));
      setTotal((n) => Math.max(0, n - 1));
    }
    router.refresh();
  };

  const reschedule = async (iso: string): Promise<string | null> => {
    if (!moving) return null;
    const res = await sendJson<{ revision: number }>("PATCH", `/api/posts/${moving.id}`, {
      isDraft: false,
      scheduledFor: iso,
      revision: moving.revision,
    });
    if (!res.ok) return res.error;
    setPosts((prev) =>
      prev
        .map((p) => (p.id === moving.id ? { ...p, scheduledFor: iso, revision: res.data.revision } : p))
        .sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor)),
    );
    setMoving(null);
    toast({ title: SCHEDULED_COPY.rescheduled });
    return null;
  };

  if (posts.length === 0 && !cursor) return null;

  return (
    <section aria-labelledby="scheduled-heading" className="mt-3 flex flex-col gap-2">
      <h2 id="scheduled-heading" className="px-1 text-label uppercase text-pencil">
        {SCHEDULED_COPY.heading(total)}
      </h2>
      <p className="px-1 text-ui-sm text-pencil">{SCHEDULED_COPY.note}</p>
      <ul className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
        {posts.map((p) => {
          const name = p.title || p.excerpt || "Untitled";
          return (
            <li key={p.id} className="flex items-center gap-2 py-2 pl-4 pr-2">
              <Link href={`/post/${p.id}/edit`} className="flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-0.5 hover:text-coral-ink">
                <span className="truncate font-reading text-title font-medium">{name}</span>
                <span className="flex items-center gap-1.5 text-ui-sm text-ink">
                  <IconCalendarClock size={15} className="shrink-0 text-pencil" aria-hidden="true" />
                  <time dateTime={p.scheduledFor}>{hydrated ? scheduledTimeLabel(p.scheduledFor) : "\u00a0"}</time>
                </span>
                <span className="truncate text-ui-xs text-pencil">
                  {[draftContext(p), p.communityName].filter(Boolean).join(" · ")}
                </span>
              </Link>
              <Menu>
                <MenuTrigger
                  aria-label={`Options for ${name}`}
                  className="press grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink data-[state=open]:bg-sand"
                >
                  <IconDots size={20} aria-hidden="true" />
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem icon={<IconPencil />} onSelect={() => router.push(`/post/${p.id}/edit`)}>
                    {SCHEDULED_COPY.edit}
                  </MenuItem>
                  <MenuItem icon={<IconCalendarClock />} onSelect={() => setMoving(p)}>
                    {SCHEDULED_COPY.reschedule}
                  </MenuItem>
                  <MenuItem icon={<IconX />} onSelect={() => setCancelling(p)}>
                    {SCHEDULED_COPY.cancel}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </li>
          );
        })}
      </ul>
      {cursor && (
        <Button variant="secondary" size="sm" className="self-center" onClick={loadMore} loading={loading}>
          Load more
        </Button>
      )}

      <Sheet open={!!moving} onOpenChange={(open) => !open && setMoving(null)}>
        <SheetContent title={SCHEDULED_COPY.reschedule}>
          {moving && <TimeForm key={moving.id} at={moving.scheduledFor} onSave={reschedule} />}
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={!!cancelling}
        onOpenChange={(open) => !open && setCancelling(null)}
        title={SCHEDULED_COPY.cancelConfirm.title}
        description={SCHEDULED_COPY.cancelConfirm.body}
        confirmLabel={SCHEDULED_COPY.cancelConfirm.confirm}
        cancelLabel="Keep it"
        isLoading={busy}
        onConfirm={cancel}
      />
    </section>
  );
}

function TimeForm({ at, onSave }: { at: string; onSave: (iso: string) => Promise<string | null> }) {
  const [value, setValue] = useState(() => toLocalInput(at));
  const [soonest] = useState(() => toLocalInput(new Date(Date.now() + 5 * 60_000).toISOString()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const iso = fromLocalInput(value);
    // A time that has passed would put it up now.
    if (!iso || Date.parse(iso) <= Date.now() + 60_000) return setError("Choose a time in the future.");
    setBusy(true);
    setError(await onSave(iso));
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-label uppercase text-pencil">Publish at</span>
        <input
          type="datetime-local"
          required
          value={value}
          min={soonest}
          onChange={(e) => setValue(e.target.value)}
          className="min-h-tap w-full rounded-field border border-rule-strong bg-sheet px-3 text-ui-lg text-ink focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
        />
      </label>
      {error && (
        <p role="alert" className="text-ui text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save
      </Button>
    </form>
  );
}
