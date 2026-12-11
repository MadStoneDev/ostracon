"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { COMMUNITY_TEXT, JOIN_STATE_LABELS, type JoinState } from "@ostracon/shared/community-rules";
import { toast } from "@/hooks/use-toast";
import ConfirmDialog from "@/components/ui/confirm-dialog";

/**
 * Join / Request / Joined (Connect.dc.html, Community.dc.html): coral to
 * join or ask to join; outlined once you're in (or waiting). Pressing
 * Joined asks before leaving; pressing Requested withdraws the request.
 */
export default function JoinButton({
  communityName,
  displayName,
  initial,
  approval,
  isCreator = false,
  size = "sm",
  className,
}: {
  communityName: string;
  displayName: string;
  initial: JoinState;
  /** Joining needs approval (after leaving, the button says Request). */
  approval: boolean;
  /** Whoever created it can't leave from here. */
  isCreator?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<JoinState>(initial);
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const call = async (method: "POST" | "DELETE") => {
    setBusy(true);
    try {
      const res = await fetch(`/api/communities/${encodeURIComponent(communityName)}/join`, { method });
      const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
      if (!res.ok) {
        if (data.status === "requested") setState("requested");
        throw new Error(data.error || "Something went wrong");
      }
      if (method === "POST") {
        setState(data.status === "requested" ? "requested" : "joined");
        toast({
          title: data.status === "requested" ? COMMUNITY_TEXT.requestSent : COMMUNITY_TEXT.joined(displayName),
        });
      } else {
        setState(approval ? "request" : "join");
        toast({ title: state === "requested" ? COMMUNITY_TEXT.requestWithdrawn : COMMUNITY_TEXT.left(displayName) });
      }
      router.refresh();
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const onClick = () => {
    if (busy) return;
    if (state === "joined") {
      if (isCreator) {
        toast({ title: COMMUNITY_TEXT.creatorCantLeave });
        return;
      }
      setConfirmLeave(true);
    } else if (state === "requested") {
      void call("DELETE");
    } else {
      void call("POST");
    }
  };

  const active = state === "join" || state === "request";
  const label = JOIN_STATE_LABELS[state];
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-pressed={!active}
        className={cn(
          "press inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-pill border font-sans font-medium transition-colors duration-160 ease-out disabled:opacity-60",
          size === "md" ? "h-10 px-[18px] text-ui-lg" : "tap-extend h-9 px-3.5 text-ui",
          active
            ? "border-coral bg-coral text-on-coral hover:bg-coral/90"
            : size === "md"
              ? "border-rule-strong bg-sheet text-ink hover:bg-sand"
              : "border-rule-strong bg-transparent text-pencil hover:bg-sand hover:text-ink",
          className,
        )}
      >
        {label}
        <span className="sr-only"> {displayName}</span>
      </button>
      <ConfirmDialog
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        title={COMMUNITY_TEXT.leaveTitle(displayName)}
        description={COMMUNITY_TEXT.leaveBody}
        confirmLabel={COMMUNITY_TEXT.leaveConfirm}
        onConfirm={() => call("DELETE")}
      />
    </>
  );
}
