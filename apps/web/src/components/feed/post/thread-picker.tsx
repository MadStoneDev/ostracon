"use client";

import { useEffect, useState } from "react";
import { IconBookmarks, IconCheck, IconChevronRight, IconPlus } from "@tabler/icons-react";
import { listMyThreadsAction } from "@/actions/series-actions";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  THREAD_PICKER_TEXT as T,
  threadChipLabel,
  threadPickerLine,
  type ThreadSummary,
} from "@ostracon/shared/series";

/** The thread a post goes in: one of yours (by slug), or a new one (slug null). */
export type PickedThread = { slug: string | null; title: string };

/**
 * "Add to a thread" under the text (F.39). Dashed while empty; once a
 * thread is picked, coral: "<Thread name> · Part N". It opens a sheet:
 * Start a new thread (asks only for a name), Your threads (newest first,
 * "N parts · last <time> · Part N next") and Not in a thread. Joining a
 * thread is always this pick, never a name that happens to match.
 */
export default function ThreadPicker({
  value,
  part,
  onPick,
  disabled = false,
}: {
  value: PickedThread | null;
  part: number | null;
  /** A thread (with its next part number), or null for Not in a thread. */
  onPick: (thread: PickedThread | null, nextPart: number | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!open || threads) return;
    let live = true;
    listMyThreadsAction().then((list) => live && setThreads(list));
    return () => {
      live = false;
    };
  }, [open, threads]);

  function close() {
    setOpen(false);
    setNaming(false);
    setName("");
  }

  function pick(thread: PickedThread | null, nextPart: number | null) {
    close();
    onPick(thread, nextPart);
  }

  const picked = !!value?.title;
  const now = new Date();

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn(
          "press inline-flex min-h-tap max-w-full items-center gap-2 self-start rounded-pill px-3.5 text-ui font-medium transition-colors disabled:opacity-50",
          picked
            ? "border border-coral bg-coral-tint text-ink"
            : "border border-dashed border-rule-strong text-ink hover:bg-sand",
        )}
      >
        <IconBookmarks size={16} aria-hidden="true" className={picked ? "text-coral-ink" : "text-pencil"} />
        <span className="min-w-0 truncate">{picked ? threadChipLabel(value!.title, part) : T.add}</span>
      </button>

      <Sheet open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <SheetContent title={T.sheetTitle}>
          <div className="flex flex-col gap-1 px-gutter pb-4 sm:px-6 sm:pb-6">
            {naming ? (
              <form
                className="flex flex-col gap-3 py-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const title = name.trim();
                  if (title) pick({ slug: null, title }, 1);
                }}
              >
                <label htmlFor="new-thread-name" className="text-ui-sm font-medium">
                  {T.nameLabel}
                </label>
                <Input
                  id="new-thread-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={T.namePlaceholder}
                  maxLength={120}
                  autoFocus
                />
                <Button type="submit" block disabled={!name.trim()}>
                  {T.create}
                </Button>
                <Button type="button" block variant="ghost" onClick={() => setNaming(false)}>
                  Back
                </Button>
              </form>
            ) : (
              <>
                <SheetRow
                  icon={<IconPlus size={18} aria-hidden="true" />}
                  label={T.startNew}
                  detail={T.startNewHint}
                  tone="coral"
                  onClick={() => setNaming(true)}
                  trailing={<IconChevronRight size={18} aria-hidden="true" className="text-pencil" />}
                />
                <h3 className="px-1 pb-1 pt-4 text-ui-xs font-semibold uppercase tracking-wide text-pencil">{T.yours}</h3>
                {threads === null ? (
                  <p className="px-1 py-3 text-ui-sm text-pencil">Loading…</p>
                ) : threads.length === 0 ? (
                  <p className="px-1 py-3 text-ui-sm text-pencil">{T.empty}</p>
                ) : (
                  <ul className="flex max-h-[45vh] flex-col overflow-y-auto">
                    {threads.map((t) => {
                      const on = !!value?.slug && value.slug === t.slug;
                      return (
                        <li key={t.slug}>
                          <SheetRow
                            label={t.title}
                            detail={threadPickerLine(t, now)}
                            selected={on}
                            onClick={() => pick({ slug: t.slug, title: t.title }, t.nextPart)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="mt-2 border-t border-rule pt-2">
                  <SheetRow label={T.none} detail={T.noneHint} selected={!picked} onClick={() => pick(null, null)} />
                </div>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function SheetRow({
  label,
  detail,
  icon,
  trailing,
  selected = false,
  tone = "ink",
  onClick,
}: {
  label: string;
  detail?: string;
  icon?: React.ReactNode;
  trailing?: React.ReactNode;
  selected?: boolean;
  tone?: "ink" | "coral";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="press flex min-h-[56px] w-full items-center gap-3 rounded-card px-2 py-2 text-left hover:bg-sand"
    >
      {icon ? <span className={tone === "coral" ? "text-coral-ink" : "text-pencil"}>{icon}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("text-ui-lg font-medium", tone === "coral" && "text-coral-ink")}>{label}</span>
        {detail ? <span className="text-ui-xs text-pencil">{detail}</span> : null}
      </span>
      {selected ? <IconCheck size={18} aria-hidden="true" className="shrink-0 text-coral-ink" /> : trailing}
    </button>
  );
}
