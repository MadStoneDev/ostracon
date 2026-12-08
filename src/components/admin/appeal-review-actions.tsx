"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconX } from "@tabler/icons-react";
import { reviewAppealAsAdmin } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
    <div className="flex flex-col gap-2 border-t border-sand pt-3">
      <Input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Review note (shown to user)…"
        aria-label="Review note (shown to user)"
        disabled={pending}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          size="lg"
          block
          onClick={() => review(true)}
          disabled={pending}
        >
          <IconCheck stroke={1.5} aria-hidden="true" />
          Approve
        </Button>
        <Button
          type="button"
          size="lg"
          variant="secondary"
          block
          onClick={() => review(false)}
          disabled={pending}
        >
          <IconX stroke={1.5} aria-hidden="true" />
          Reject
        </Button>
      </div>
    </div>
  );
}
