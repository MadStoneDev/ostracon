"use client";

import RadioGroup from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { IconCircleCheck } from "@tabler/icons-react";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { reportUser } from "@/actions/report-actions";

export default function ReportForm({ userId }: { userId: string }) {
  // States
  const router = useRouter();
  const [moreInfoLength, setMoreInfoLength] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [moreInfo, setMoreInfo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Variables
  const MIN_REASON_LENGTH = 15; // Minimum length of the reason in words

  const options = [
    {
      label: "This person appears to be under 21",
      value: "[UNDERAGE] User appears to be under 21",
    },
    {
      label: "Inappropriate or offensive content",
      value: "inappropriate",
    },
    {
      label: "This person is pretending to be someone else",
      value: "fake_account",
    },
    {
      label: "This person is harassing me or someone else",
      value: "harassment",
    },
    { label: "Suspicious or scam activity", value: "suspicious" },
    {
      label: "Sharing personal or private information",
      value: "privacy",
    },
    {
      label: "This content contains violence or physical harm",
      value: "violence",
    },
    { label: "Spam or unwanted commercial content", value: "spam" },
    {
      label: "I'm concerned about this person's wellbeing",
      value: "concern",
    },
  ];

  // Effects
  useEffect(() => {
    const words = moreInfo.trim().split(/\s+/).filter(Boolean).length;
    setMoreInfoLength(words);
  }, [moreInfo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOption === null || moreInfoLength < MIN_REASON_LENGTH) return;

    setIsSubmitting(true);
    setError(null);

    const reason = options[selectedOption].value;
    const result = await reportUser(userId, reason, moreInfo);

    if (result.success) {
      setSuccess(true);
      setTimeout(() => {
        router.back();
      }, 1500);
    } else {
      setError(result.error || "Failed to report user");
    }

    setIsSubmitting(false);
  };

  if (success) {
    return (
      <div className="p-4 text-center">
        <p className="inline-flex items-center gap-2 text-ui-lg font-semibold text-ink">
          <IconCircleCheck size={20} stroke={1.5} aria-hidden="true" className="shrink-0" />
          Thank you for your report. We will review it shortly.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`flex flex-col items-stretch w-full`}
    >
      <RadioGroup
        options={options}
        selectedOption={selectedOption}
        setSelectedOption={setSelectedOption}
      />

      <article className={`my-4`}>
        <span className={`text-label uppercase text-pencil`}>
          Please provide more details (min. {MIN_REASON_LENGTH} words)
        </span>
        <Textarea
          className={`mt-2 h-[100px] min-h-0 resize-none`}
          placeholder={`Start typing here...`}
          value={moreInfo}
          onChange={(e) => {
            setMoreInfo(e.target.value);
          }}
        />
      </article>

      {error && (
        <div role="alert" className="mb-2 p-3 text-ui bg-destructive/10 text-destructive rounded-field">
          {error}
        </div>
      )}

      <Button
        type="submit"
        variant="accent"
        block
        className={`mt-2`}
        disabled={
          selectedOption === null ||
          moreInfoLength < MIN_REASON_LENGTH ||
          isSubmitting
        }
      >
        {isSubmitting ? "Submitting..." : "Report User"}
      </Button>
    </form>
  );
}
