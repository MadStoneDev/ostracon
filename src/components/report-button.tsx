"use client";

import { useState } from "react";
import { User } from "@supabase/supabase-js";
import { IconFlag, IconSkull, IconX } from "@tabler/icons-react";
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
  const buttonSize = size === "sm" ? "p-1" : size === "lg" ? "p-3" : "p-2";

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
        className={`${buttonSize} text-green-600 dark:text-green-400 ${className}`}
      >
        <span className="text-xs">Reported</span>
      </div>
    );
  }

  return (
    <>
      {!hideTrigger && (
      <button
        onClick={() => setShowModal(true)}
        className={`${buttonSize} text-dark dark:text-light hover:text-primary md:hover:scale-110 transition-all duration-300 ease-in-out ${className}`}
        title={`Report ${type}`}
      >
        {type === "profile" ? (
          <IconSkull size={iconSize} />
        ) : (
          <IconFlag size={iconSize} />
        )}
      </button>
      )}

      {/* Report Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-ink/40 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label={`Report ${type}`} className="w-full max-w-md rounded-card-lg border border-rule bg-sheet text-ink shadow-pop">
            <div className="p-6">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-lg font-bold">Report {type}</h3>
                <button
                  onClick={() => setShowModal(false)}
                  className="text-neutral-500 hover:text-neutral-700"
                >
                  <IconX className="w-5 h-5" />
                </button>
              </div>

              <div className="mb-4">
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-3">
                  Why are you reporting this {type}?
                </p>

                <div className="space-y-2">
                  {reportReasons[type].map((reason) => (
                    <label key={reason} className="flex items-center">
                      <input
                        type="radio"
                        name="reason"
                        value={reason}
                        checked={selectedReason === reason}
                        onChange={(e) => setSelectedReason(e.target.value)}
                        className="mr-2"
                      />
                      <span className="text-sm">{reason}</span>
                    </label>
                  ))}
                </div>

                {selectedReason === "Other" && (
                  <textarea
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Please describe the issue..."
                    className="w-full mt-3 p-2 border border-neutral-300 dark:border-neutral-600 rounded focus:ring-2 focus:ring-primary focus:border-transparent dark:bg-neutral-700"
                    rows={3}
                  />
                )}
              </div>

              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => {
                    setSelectedReason("");
                    setShowModal(false);
                  }}
                  className="px-4 py-2 text-neutral-600 hover:text-neutral-800 transition-colors"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  onClick={handleReport}
                  disabled={
                    !selectedReason ||
                    (selectedReason === "Other" && !customReason.trim()) ||
                    isSubmitting
                  }
                  className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? "Reporting..." : "Submit Report"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
