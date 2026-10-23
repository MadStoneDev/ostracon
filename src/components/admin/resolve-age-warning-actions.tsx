"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconBan, IconX } from "@tabler/icons-react";
import { resolveAgeWarning } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

interface Props {
  warningId: string;
}

export default function ResolveAgeWarningActions({ warningId }: Props) {
  const [pending, start] = useTransition();
  const [notes, setNotes] = useState("");

  const resolve = (
    resolution: "verified" | "suspended" | "dismissed",
    confirmMsg?: string,
  ) => {
    if (confirmMsg && !confirm(confirmMsg)) return;
    start(async () => {
      const res = await resolveAgeWarning(warningId, resolution, notes || undefined);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
    });
  };

  return (
    <div className="mt-3 flex items-center gap-2 flex-wrap">
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (internal)…"
        className="flex-1 min-w-[160px] px-2 py-1.5 text-xs rounded-md bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none"
        disabled={pending}
      />
      <button
        type="button"
        onClick={() => resolve("verified")}
        disabled={pending}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50"
      >
        <IconCheck size={12} />
        Verified
      </button>
      <button
        type="button"
        onClick={() =>
          resolve("suspended", "Suspend this account? They won't be able to sign in.")
        }
        disabled={pending}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
      >
        <IconBan size={12} />
        Suspend
      </button>
      <button
        type="button"
        onClick={() => resolve("dismissed")}
        disabled={pending}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 disabled:opacity-50"
      >
        <IconX size={12} />
        Dismiss
      </button>
    </div>
  );
}
