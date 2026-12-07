"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import RadioGroup from "@/components/ui/radio-group";
import { reportMessage } from "@/actions/message-actions";
import {
  MAX_REPORT_DETAILS_LENGTH,
  MESSAGE_REPORT_REASONS,
} from "@/lib/messages/message-rules";
import { toast } from "@/hooks/use-toast";

type ReportableMessage = {
  id: string;
  content: string | null;
  message_type: string;
};

const OPTIONS = MESSAGE_REPORT_REASONS.map((r) => ({
  label: r.label,
  value: r.value,
}));

/** Render with key={message?.id} so the form resets for each message. */
export default function ReportMessageDialog({
  message,
  senderName,
  onClose,
}: {
  message: ReportableMessage | null;
  senderName?: string;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview =
    message?.message_type === "text"
      ? message.content
      : message?.message_type === "image"
        ? "📷 Image"
        : message?.message_type === "gif"
          ? "GIF"
          : message?.message_type === "voice"
            ? "🎤 Voice message"
            : message?.content;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message || selected === null) return;
    setSubmitting(true);
    setError(null);
    const result = await reportMessage(
      message.id,
      OPTIONS[selected].value,
      details,
    );
    setSubmitting(false);
    if (!result.success) {
      setError(result.error || "Failed to report message");
      return;
    }
    toast({ title: "Thanks. Our moderators will review this message." });
    onClose();
  };

  return (
    <Dialog open={!!message} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Report message</DialogTitle>
          <DialogDescription>
            Moderators will see this message
            {senderName ? ` from ${senderName}` : ""}, the conversation it came
            from, and who sent and reported it. The sender isn&apos;t told who
            reported them.
          </DialogDescription>
        </DialogHeader>

        {preview && (
          <blockquote className="px-3 py-2 text-sm border-l-2 border-dark/20 dark:border-light/20 bg-dark/5 dark:bg-light/5 rounded line-clamp-4 break-words">
            {preview}
          </blockquote>
        )}

        <form onSubmit={submit} className="flex flex-col">
          <RadioGroup
            options={OPTIONS}
            selectedOption={selected}
            setSelectedOption={setSelected}
          />

          <label className="text-sm font-bold" htmlFor="report-message-details">
            Anything else we should know? (optional)
          </label>
          <textarea
            id="report-message-details"
            value={details}
            maxLength={MAX_REPORT_DETAILS_LENGTH}
            onChange={(e) => setDetails(e.target.value)}
            className="mt-1 py-2 w-full h-[80px] bg-transparent text-sm resize-none border-b border-neutral-300 focus:outline-none"
            placeholder="Start typing here..."
          />

          {error && (
            <div className="mt-2 p-2 text-sm bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={selected === null || submitting}
            className="mt-4 py-2 rounded enabled:bg-primary disabled:bg-neutral-400 text-light font-bold disabled:opacity-50"
          >
            {submitting ? "Reporting..." : "Report message"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
