"use client";

import { useTransition } from "react";
import { IconAlertTriangle } from "@tabler/icons-react";
import { issueAgeWarning } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

interface Props {
  userId: string;
  reportId?: string;
}

export default function IssueAgeWarningButton({ userId, reportId }: Props) {
  const [pending, start] = useTransition();

  const issue = () => {
    const reason = prompt(
      "What makes you think this user is under 21?\n\n" +
        "This issues a sticky warning banner on their account and a notification. " +
        "They'll be asked to verify their age. Leaving the field blank cancels.",
    );
    if (!reason) return;

    start(async () => {
      const res = await issueAgeWarning(userId, reason, reportId);
      if (!res.success) {
        toast({ title: res.error || "Failed", variant: "destructive" });
        return;
      }
      toast({ title: "Age warning issued" });
    });
  };

  return (
    <button
      type="button"
      onClick={issue}
      disabled={pending}
      className="press flex min-h-tap w-full items-center justify-center gap-2 rounded-pill bg-amber-tint px-4 text-ui font-semibold text-amber-ink hover:bg-amber-tint/80 disabled:opacity-50 sm:w-fit"
    >
      <IconAlertTriangle size={18} stroke={1.5} aria-hidden="true" />
      Issue age warning
    </button>
  );
}
