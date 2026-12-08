"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IconAlertTriangle } from "@tabler/icons-react";
import { acknowledgeMyWarning } from "@/actions/warning-actions";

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
    <div role="alert" className="sticky top-0 z-30 bg-amber-500 text-white text-sm shadow-md">
      <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-start gap-3">
        <IconAlertTriangle size={18} className="flex-shrink-0 mt-0.5" aria-hidden />
        <div className="flex-1 min-w-0">
          <div className="font-semibold">You&apos;ve received a warning from the moderators</div>
          <p className="text-xs mt-0.5">
            <span className="opacity-90">Rule broken: </span>
            <span className="font-semibold">{rule}</span>
            <span className="opacity-90">
              {communityName ? ` (rules of ${communityName})` : " (Ostracon rules)"}
            </span>
          </p>
          {note && (
            <p className="text-xs mt-1 whitespace-pre-wrap break-words">
              <span className="opacity-90">Moderator&apos;s note: </span>
              {note}
            </p>
          )}
          <p className="text-[10px] opacity-80 mt-1">
            Issued {new Date(issuedAt).toLocaleDateString()}. Repeated warnings can lead to a
            suspension.{" "}
            <Link href="/terms-of-service" className="underline hover:no-underline">
              Read the rules
            </Link>
          </p>
          {error && <p className="text-xs mt-1 font-semibold">{error}</p>}
        </div>
        <button
          type="button"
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
          className="shrink-0 px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-bold disabled:opacity-60"
        >
          {pending ? "Saving…" : "I understand"}
        </button>
      </div>
    </div>
  );
}
