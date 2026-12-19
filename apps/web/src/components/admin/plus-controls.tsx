"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { grantPlus, removePlus, unscheduleUserPosts } from "@/actions/admin-actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

const inputClass =
  "h-11 w-full rounded-field border border-rule-strong bg-sheet px-3 text-ui text-ink focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50";

/** The end of a day, where the admin is: "until 3 Feb" includes 3 Feb. */
function endOfDay(date: string): string | null {
  const d = new Date(`${date}T23:59:59`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Grant Ostracon+ with an end date or none, and Remove (admins only, G.1).
 * Both are audited. Remove only ends what staff gave: a paid subscription
 * is Stripe's.
 */
export function PlusControls({ userId, username, hasGrant }: { userId: string; username: string; hasGrant: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [ends, setEnds] = useState<"never" | "date">("never");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");

  const grant = (e: React.FormEvent) => {
    e.preventDefault();
    const until = ends === "date" ? endOfDay(date) : null;
    if (ends === "date" && !until) return;
    start(async () => {
      const res = await grantPlus(userId, until, reason);
      toast(res.success ? { title: `@${username} has Ostracon+` } : { title: res.error || "Failed", variant: "destructive" });
      if (res.success) {
        setOpen(false);
        setReason("");
        router.refresh();
      }
    });
  };

  const remove = () => {
    const why = prompt(`Remove Ostracon+ from @${username}? Reason (for the audit log):`);
    if (why === null) return;
    start(async () => {
      const res = await removePlus(userId, why);
      toast(res.success ? { title: "Ostracon+ removed" } : { title: res.error || "Failed", variant: "destructive" });
      if (res.success) router.refresh();
    });
  };

  if (!open) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setOpen(true)} disabled={pending}>
          {hasGrant ? "Change end date" : "Grant Ostracon+"}
        </Button>
        {hasGrant && (
          <Button size="sm" variant="secondary" onClick={remove} loading={pending}>
            Remove
          </Button>
        )}
      </div>
    );
  }
  return (
    <form onSubmit={grant} className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-label uppercase text-pencil">Ends</legend>
        {(
          [
            ["never", "No end"],
            ["date", "After a date"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-tap items-center gap-2.5 text-ui text-ink">
            <input
              type="radio"
              name="plus-ends"
              checked={ends === value}
              onChange={() => setEnds(value)}
              className="size-5 accent-[rgb(var(--ink))]"
            />
            {label}
          </label>
        ))}
        {ends === "date" && (
          <input
            type="date"
            required
            aria-label="Last day"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputClass}
          />
        )}
      </fieldset>
      <label className="flex flex-col gap-1">
        <span className="text-label uppercase text-pencil">Reason (audit log)</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} className={inputClass} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending}>
          Grant Ostracon+
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Move everything they've scheduled back to their drafts. Audited; they're told. */
export function UnscheduleButton({ userId, username }: { userId: string; username: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={pending}
      className="self-start"
      onClick={() => {
        const why = prompt(`Move @${username}'s scheduled posts to their drafts? Reason (for the audit log):`);
        if (why === null) return;
        start(async () => {
          const res = await unscheduleUserPosts(userId, why);
          toast(res.success ? { title: "Moved to their drafts" } : { title: res.error || "Failed", variant: "destructive" });
          if (res.success) router.refresh();
        });
      }}
    >
      Move to drafts
    </Button>
  );
}
