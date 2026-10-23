"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconX } from "@tabler/icons-react";
import { reviewAppealAsAdmin } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

interface Props {
  appealId: string;
  type: "flag" | "report";
}

export default function AppealReviewActions({ appealId, type }: Props) {
  const [pending, start] = useTransition();
  const [notes, setNotes] = useState("");

  const review = (approved: boolean) => {
    start(async () => {
      const res = await reviewAppealAsAdmin(appealId, type, approved, notes || undefined);
      if (!res.success) toast({ title: res.error || "Failed", variant: "destructive" });
    });
  };

  return (
    <div className="mt-3 flex items-center gap-2 flex-wrap">
      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Review note (shown to user)…"
        className="flex-1 min-w-[200px] px-2 py-1.5 text-xs rounded-md bg-neutral-100 dark:bg-neutral-800 border border-transparent focus:border-primary focus:outline-none"
        disabled={pending}
      />
      <button
        type="button"
        onClick={() => review(true)}
        disabled={pending}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50"
      >
        <IconCheck size={12} />
        Approve
      </button>
      <button
        type="button"
        onClick={() => review(false)}
        disabled={pending}
        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
      >
        <IconX size={12} />
        Reject
      </button>
    </div>
  );
}
