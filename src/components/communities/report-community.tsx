"use client";

import { useState } from "react";
import { IconFlag } from "@tabler/icons-react";

import { reportCommunity } from "@/actions/report-actions";
import { toast } from "@/hooks/use-toast";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const REASONS = [
  "Harassment or hate",
  "Encourages self-harm",
  "NSFW but not marked",
  "Illegal content",
  "Spam or scams",
  "Something else",
] as const;

/** "Report this community" (Community.dc.html, About tab): goes to staff. */
export default function ReportCommunity({
  communityId,
  communityName,
}: {
  communityId: string;
  communityName: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason) {
      setError("Choose a reason");
      return;
    }
    setSending(true);
    setError(null);
    const result = await reportCommunity(communityId, reason, details.trim() || undefined);
    setSending(false);
    if (!result.success) {
      setError(result.error ?? "Couldn't send your report");
      return;
    }
    setOpen(false);
    setReason(null);
    setDetails("");
    toast({ title: "Thanks. Staff will look at it." });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-tap w-fit items-center gap-1.5 text-ui font-medium text-coral-ink hover:underline"
      >
        <IconFlag size={16} aria-hidden="true" />
        Report this community
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title={`Report ${communityName}`}
          description="Staff read every report. The community's moderators don't see who sent it."
        >
          <form onSubmit={submit} className="flex flex-col gap-4 px-gutter pb-4 sm:px-6 sm:pb-6">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-label uppercase text-pencil">What&apos;s wrong?</legend>
              {REASONS.map((r) => (
                <label
                  key={r}
                  className={cn(
                    "flex min-h-tap cursor-pointer items-center gap-3 rounded-field border px-3 text-ui-lg transition-colors duration-160 ease-out",
                    reason === r ? "border-coral-ink bg-coral-tint" : "border-rule hover:bg-sand",
                  )}
                >
                  <input
                    type="radio"
                    name="community-report-reason"
                    value={r}
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="size-4 accent-[rgb(var(--coral-ink))]"
                  />
                  {r}
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-1.5">
              <span className="text-ui-sm font-medium">More detail (optional)</span>
              <Textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Links to posts or anything that helps"
              />
            </label>
            {error && (
              <p role="alert" className="text-ui-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" loading={sending} className="self-end">
              Send report
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}
