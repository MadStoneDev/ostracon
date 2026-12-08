"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitFlagAppeal, submitReportAppeal } from "@/actions/appeal-actions";
import { IconCircleCheck } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";

export default function AppealForm({
  type,
  resolutionId,
}: {
  type: "flag" | "report";
  resolutionId: string;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    const submitFn = type === "flag" ? submitFlagAppeal : submitReportAppeal;
    const result = await submitFn(resolutionId, reason);

    if (result.success) {
      setSuccess(true);
      setTimeout(() => router.push("/"), 2000);
    } else {
      setError(result.error || "Failed to submit appeal");
    }

    setIsSubmitting(false);
  };

  if (success) {
    return (
      <div role="status" className="border border-rule-strong rounded-card p-4 bg-sheet">
        <p className="flex items-center gap-2 text-ui-lg font-semibold text-ink">
          <IconCircleCheck size={20} stroke={1.5} aria-hidden="true" className="shrink-0" />
          Appeal submitted successfully!
        </p>
        <p className="text-ui text-pencil mt-1">Redirecting...</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="reason" className="block text-label uppercase text-pencil mb-2">
          Reason for Appeal
        </label>
        <Textarea
          id="reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Explain why you believe this decision should be reconsidered (20-1000 characters)..."
          rows={6}
          className="resize-none"
          minLength={20}
          maxLength={1000}
          required
        />
        <p className="text-ui-xs text-pencil mt-1">
          {reason.length}/1000 characters (minimum 20)
        </p>
      </div>

      {error && (
        <p role="alert" className="text-ui text-destructive">{error}</p>
      )}

      <Button
        type="submit"
        variant="accent"
        disabled={isSubmitting || reason.trim().length < 20}
      >
        {isSubmitting ? "Submitting..." : "Submit Appeal"}
      </Button>
    </form>
  );
}
