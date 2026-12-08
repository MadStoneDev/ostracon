"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  IconAlertTriangle,
  IconBan,
  IconCheck,
  IconClockPause,
  IconPhotoOff,
  IconTrash,
  IconUserCheck,
} from "@tabler/icons-react";
import {
  banUser,
  removeContent,
  removeFlaggedImage,
  resolveReport,
  setAccountStatus,
  suspendUser,
  warnUser,
  type QueueRef,
} from "@/actions/admin-actions";
import { SUSPENSION_OPTIONS } from "@/lib/admin/queue-policy";
import { toast } from "@/hooks/use-toast";

/**
 * One-tap moderation actions, sized for a thumb. Used on the item view
 * (/admin/reports/[kind]/[id]) and the user view (/admin/users/[id]). Sticks
 * above the bottom nav on phones. Every action writes the audit log; taken
 * from an item, it also resolves the item.
 */
export default function ModerationActions({
  item,
  open = true,
  subject,
  content,
  canRemoveImage,
  currentStatus,
  backHref,
}: {
  item?: QueueRef;
  open?: boolean;
  subject?: { id: string; username: string | null } | null;
  content?: { type: "post" | "comment" | "message"; id: string } | null;
  canRemoveImage?: boolean;
  currentStatus?: string;
  /** Where to go after resolving an item. */
  backHref?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [choosingSuspension, setChoosingSuspension] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const who = subject?.username ? `@${subject.username}` : "this user";

  const run = (
    label: string,
    fn: () => Promise<{ success: boolean; error?: string }>,
    leave = !!item,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.success) {
        toast({ title: res.error || "Failed", variant: "destructive" });
        return;
      }
      toast({ title: label });
      setNote("");
      setChoosingSuspension(false);
      if (leave && backHref) router.push(backHref);
      else router.refresh();
    });

  const needNote = (what: string) => {
    if (note.trim().length >= 3) return false;
    toast({ title: `Add a reason for the ${what} first`, variant: "destructive" });
    noteRef.current?.focus();
    return true;
  };

  const btn =
    "flex items-center justify-center gap-2 min-h-[48px] px-3 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50";

  return (
    <div className="sticky bottom-[84px] md:bottom-4 z-40 mt-4 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-dark/95 backdrop-blur shadow-lg">
      <textarea
        ref={noteRef}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={
          subject ? `Reason or note (shown in the audit log; needed to warn)` : "Optional note…"
        }
        rows={2}
        maxLength={1000}
        disabled={pending}
        className="w-full px-3 py-2 text-sm rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none resize-none"
      />

      {choosingSuspension && subject ? (
        <div className="mt-2 grid gap-2">
          <p className="text-xs font-semibold opacity-70">Suspend {who} for…</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {SUSPENSION_OPTIONS.map((o) => (
              <button
                key={o.label}
                type="button"
                disabled={pending}
                onClick={() =>
                  run(`Suspended ${who}`, () => suspendUser(subject.id, o.hours, note, item))
                }
                className={`${btn} bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25`}
              >
                {o.label}
              </button>
            ))}
            <button
              type="button"
              disabled={pending}
              onClick={() => setChoosingSuspension(false)}
              className={`${btn} bg-neutral-100 dark:bg-neutral-800`}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {item && open && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run("Resolved", () => resolveReport(item.kind, item.id, note || undefined))
              }
              className={`${btn} bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25`}
            >
              <IconCheck size={18} /> Resolve
            </button>
          )}
          {content && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm(`Remove this ${content.type}? It's hidden everywhere and kept for the record.`)) return;
                run(`${content.type[0].toUpperCase()}${content.type.slice(1)} removed`, () =>
                  removeContent(content, { reason: note, item }),
                );
              }}
              className={`${btn} bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25`}
            >
              <IconTrash size={18} /> Remove {content.type}
            </button>
          )}
          {item?.kind === "image" && canRemoveImage && open && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (
                  !confirm(
                    "Remove this image? It's deleted from storage and from every profile, photo, community and message using it. This can't be undone.",
                  )
                ) {
                  return;
                }
                run("Image removed", () => removeFlaggedImage(item.id, note || undefined));
              }}
              className={`${btn} bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25`}
            >
              <IconPhotoOff size={18} /> Remove image
            </button>
          )}
          {subject && (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (needNote("warning")) return;
                  run(`Warned ${who}`, () => warnUser(subject.id, note, item));
                }}
                className={`${btn} bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25`}
              >
                <IconAlertTriangle size={18} /> Warn
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setChoosingSuspension(true)}
                className={`${btn} bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25`}
              >
                <IconClockPause size={18} /> Suspend…
              </button>
              {currentStatus !== "banned" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!confirm(`Ban ${who}? They can still appeal.`)) return;
                    run(`Banned ${who}`, () => banUser(subject.id, note, item));
                  }}
                  className={`${btn} bg-rose-600 text-white hover:bg-rose-700`}
                >
                  <IconBan size={18} /> Ban
                </button>
              )}
              {currentStatus && currentStatus !== "active" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(
                      `Reinstated ${who}`,
                      () => setAccountStatus(subject.id, "active", note || undefined),
                      false,
                    )
                  }
                  className={`${btn} bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25`}
                >
                  <IconUserCheck size={18} /> Reinstate
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
