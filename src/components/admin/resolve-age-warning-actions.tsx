"use client";

import { useState, useTransition } from "react";
import { IconCheck, IconBan, IconX } from "@tabler/icons-react";
import { resolveAgeWarning } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
    <div className="flex flex-col gap-2 border-t border-sand pt-3">
      <Input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (internal)…"
        aria-label="Notes (internal)"
        disabled={pending}
      />
      <div className="grid gap-2 sm:grid-cols-3">
        <Button
          type="button"
          size="lg"
          block
          onClick={() => resolve("verified")}
          disabled={pending}
        >
          <IconCheck stroke={1.5} aria-hidden="true" />
          Verified
        </Button>
        <Button
          type="button"
          size="lg"
          variant="secondary"
          block
          onClick={() =>
            resolve("suspended", "Suspend this account? They won't be able to sign in.")
          }
          disabled={pending}
          className="text-coral-ink hover:bg-paper"
        >
          <IconBan stroke={1.5} aria-hidden="true" />
          Suspend
        </Button>
        <Button
          type="button"
          size="lg"
          variant="secondary"
          block
          onClick={() => resolve("dismissed")}
          disabled={pending}
        >
          <IconX stroke={1.5} aria-hidden="true" />
          Dismiss
        </Button>
      </div>
    </div>
  );
}
