"use client";

import { useState } from "react";
import { User } from "@supabase/supabase-js";
import { IconCheck, IconFlag, IconSkull, IconX } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { reportFromButton } from "@/actions/report-actions";

type ReportType = "image" | "post" | "profile";

interface ReportButtonProps {
  type: ReportType;
  targetId: string; // post ID, user ID, or image URL
  currentUser: User;
  className?: string;
  size?: "sm" | "md" | "lg";
  /** Controlled: open the report dialog from elsewhere (a menu item). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Controlled use only: render just the dialog, no flag button. */
  hideTrigger?: boolean;
}

const reportReasons = {
  image: [
    "Inappropriate content",
    "Nudity or sexual content",
    "Violence or gore",
    "Drugs or weapons",
    "Spam",
    "Copyright violation",
    "Other",
  ],
  post: [
    "Harassment or bullying",
    "Hate speech",
    "Violence or threats",
    "Spam",
    "Misinformation",
    "Inappropriate content",
    "Other",
  ],
  profile: [
    "Impersonation",
    "Harassment",
    "Inappropriate username",
    "Inappropriate profile picture",
    "Spam account",
    "Underage user",
    "Other",
  ],
};

export default function ReportButton({
  type,
  targetId,
  currentUser,
  className = "",
  size = "md",
  open,
  onOpenChange,
  hideTrigger = false,
}: ReportButtonProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const showModal = open ?? ownOpen;
  const setShowModal = (next: boolean) => {
    if (open === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [selectedReason, setSelectedReason] = useState("");
  const [customReason, setCustomReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReported, setIsReported] = useState(false);

  const iconSize = size === "sm" ? "16" : size === "lg" ? "30" : "24";
  const buttonSize = size === "sm" ? "tap-extend size-9" : size === "lg" ? "size-14" : "size-11";

  const handleReport = async () => {
    if (!selectedReason) return;

    setIsSubmitting(true);

    try {
      const reason = selectedReason === "Other" ? customReason : selectedReason;

      // Through the server: users can't write report tables directly.
      const result = await reportFromButton(type, targetId, reason);
      if (!result.success) {
        toast({ title: result.error || "Failed to submit report.", variant: "destructive" });
        return;
      }

      setIsReported(true);
      setShowModal(false);
      if (hideTrigger) toast({ title: "Thanks. Our team will look at it." });
      setTimeout(() => setIsReported(false), 3000); // Reset after 3 seconds
    } catch (error) {
      console.error("Error reporting content:", error);
      toast({ title: "Failed to submit report. Please try again.", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isReported && !hideTrigger) {
    return (
      <div
        className={`${buttonSize} inline-flex items-center justify-center gap-1 text-ink ${className}`}
      >
        <IconCheck size={14} stroke={1.5} aria-hidden="true" className="shrink-0" />
        <span className="text-ui-xs">Reported</span>
      </div>
    );
  }

  return (
    <>
      {!hideTrigger && (
      <button
        onClick={() => setShowModal(true)}
        className={`press ${buttonSize} inline-grid place-items-center rounded-full text-ink hover:bg-sand ${className}`}
        title={`Report ${type}`}
        aria-label={`Report ${type}`}
      >
        {type === "profile" ? (
          <IconSkull size={iconSize} stroke={1.5} aria-hidden="true" />
        ) : (
          <IconFlag size={iconSize} stroke={1.5} aria-hidden="true" />
        )}
      </button>
      )}

      {/* Report Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-ink/40 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div role="dialog" aria-modal="true" aria-label={`Report ${type}`} className="w-full max-w-md rounded-card-lg border border-rule bg-sheet text-ink shadow-pop">
            <div className="p-6">
              <div className="flex justify-between items-start mb-4">
                <h3 className="font-reading text-title font-medium">Report {type}</h3>
                <button
                  onClick={() => setShowModal(false)}
                  aria-label="Close"
                  className="press -mr-3 -mt-3 grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink"
                >
                  <IconX size={20} stroke={1.5} aria-hidden="true" />
                </button>
              </div>

              <div className="mb-4">
                <p className="text-ui text-pencil mb-3">
                  Why are you reporting this {type}?
                </p>

                <div>
                  {reportReasons[type].map((reason) => (
                    <label key={reason} className="flex min-h-tap cursor-pointer items-center gap-3">
                      <input
                        type="radio"
                        name="reason"
                        value={reason}
                        checked={selectedReason === reason}
                        onChange={(e) => setSelectedReason(e.target.value)}
                        className="size-4 shrink-0 accent-coral-ink"
                      />
                      <span className="text-ui-lg">{reason}</span>
                    </label>
                  ))}
                </div>

                {selectedReason === "Other" && (
                  <Textarea
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Please describe the issue..."
                    className="mt-3"
                    rows={3}
                  />
                )}
              </div>

              <div className="flex gap-3 justify-end">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSelectedReason("");
                    setShowModal(false);
                  }}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={handleReport}
                  disabled={
                    !selectedReason ||
                    (selectedReason === "Other" && !customReason.trim()) ||
                    isSubmitting
                  }
                >
                  {isSubmitting ? "Reporting..." : "Submit Report"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
