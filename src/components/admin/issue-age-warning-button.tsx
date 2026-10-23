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
      className="mt-2 flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50 transition-colors"
    >
      <IconAlertTriangle size={12} />
      Issue age warning
    </button>
  );
}
