"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IconAlertTriangle } from "@tabler/icons-react";
import { acknowledgeMyWarning } from "@/actions/warning-actions";
import { Button } from "@/components/ui/button";

/**
 * A warning from the moderators: which rule was broken (a site rule or a
 * community's) and their note, until the user says they understand.
 */
export default function ModerationWarningBanner({
  id,
  rule,
  communityName,
  note,
  issuedAt,
}: {
  id: string;
  rule: string;
  communityName: string | null;
  note: string | null;
  issuedAt: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div role="alert" className="sticky top-0 z-30 border-b border-rule bg-amber-tint text-amber-ink text-ui">
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-start gap-3">
        <IconAlertTriangle size={18} stroke={1.5} className="flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <div className="font-semibold">You&apos;ve received a warning from the moderators</div>
          <p className="text-ui-sm mt-0.5">
            <span>Rule broken: </span>
            <span className="font-semibold">{rule}</span>
            <span>
              {communityName ? ` (rules of ${communityName})` : " (Ostracon rules)"}
            </span>
          </p>
          {note && (
            <p className="text-ui-sm mt-1 whitespace-pre-wrap break-words">
              <span>Moderator&apos;s note: </span>
              {note}
            </p>
          )}
          <p className="text-ui-xs mt-1">
            Issued {new Date(issuedAt).toLocaleDateString()}. Repeated warnings can lead to a
            suspension.{" "}
            <Link href="/terms-of-service" className="font-semibold underline underline-offset-2 hover:no-underline">
              Read the rules
            </Link>
          </p>
          {error && <p className="text-ui-sm mt-1 font-semibold text-destructive">{error}</p>}
        </div>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await acknowledgeMyWarning(id);
              if (!res.success) {
                setError(res.error || "Couldn't save that");
                return;
              }
              router.refresh();
            })
          }
          className="shrink-0"
        >
          {pending ? "Saving…" : "I understand"}
        </Button>
      </div>
    </div>
  );
}
