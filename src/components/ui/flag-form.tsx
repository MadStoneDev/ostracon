"use client";

import RadioGroup from "@/components/ui/radio-group";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { flagComment, flagFragment } from "@/actions/report-actions";
import { POST_FLAG_REASONS, countWords, minDetailWords } from "@/lib/reports";
import CrisisResources from "@/components/crisis/crisis-resources";

export default function FlagForm({
  postId,
  commentId,
}: {
  postId: string;
  /** Report this comment (on postId) instead of the post. */
  commentId?: string;
}) {
  // States
  const router = useRouter();
  const [moreInfoLength, setMoreInfoLength] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [moreInfo, setMoreInfo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Variables
  // "I'm worried about this person" comes first and needs no explanation.
  const options = POST_FLAG_REASONS.map((r) => ({ label: r.label, value: r.value }));
  const selectedReason =
    selectedOption === null ? null : POST_FLAG_REASONS[selectedOption];
  const MIN_REASON_LENGTH = selectedReason
    ? minDetailWords(selectedReason.value)
    : 15;
  const isWorried = selectedReason?.value === "worried";

  // Effects
  useEffect(() => {
    setMoreInfoLength(countWords(moreInfo));
  }, [moreInfo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOption === null || moreInfoLength < MIN_REASON_LENGTH) return;

    setIsSubmitting(true);
    setError(null);

    const reason = POST_FLAG_REASONS[selectedOption].value;
    const result = commentId
      ? await flagComment(commentId, reason, moreInfo)
      : await flagFragment(postId, reason, moreInfo);

    if (result.success) {
      setSuccess(true);
      // Someone worried about a person gets the crisis resources to read;
      // don't navigate away from them.
      if (reason !== "worried") {
        setTimeout(() => {
          router.push(`/post/${postId}`);
        }, 1500);
      }
    } else {
      setError(result.error || (commentId ? "Failed to report comment" : "Failed to flag post"));
    }

    setIsSubmitting(false);
  };

  if (success) {
    return (
      <div className="p-4 grid gap-4">
        <p className="text-center text-green-600 dark:text-green-400 font-bold">
          {isWorried
            ? "Thank you for looking out for them. Our team looks at these first."
            : "Thank you for your report. We will review it shortly."}
        </p>
        {isWorried && <CrisisResources context="help" className="" />}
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

      {selectedReason && "hint" in selectedReason && (
        <p className="mt-3 text-sm opacity-80">
          {selectedReason.hint} If they&apos;re in immediate danger, call 000
          (or your local emergency number).
        </p>
      )}

      <article className={`my-4`}>
        <span className={`text-sm font-bold`}>
          {MIN_REASON_LENGTH > 0
            ? `Please provide more details (min. ${MIN_REASON_LENGTH} words)`
            : "Anything that would help us (optional)"}
        </span>
        <textarea
          className={`py-2 w-full h-[100px] bg-white dark:bg-dark text-sm font-light resize-none border-b border-neutral-300 focus:outline-none focus:ring-none placeholder:text-neutral-400 dark:placeholder:text-light`}
          placeholder={`Start typing here...`}
          value={moreInfo}
          onChange={(e) => {
            setMoreInfo(e.target.value);
          }}
        />
      </article>

      {error && (
        <div className="mb-2 p-2 text-sm bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded">
          {error}
        </div>
      )}

      <button
        type="submit"
        className={`mt-2 py-2 enabled:bg-primary disabled:bg-neutral-400 text-light dark:text-dark hover:enabled:bg-dark dark:hover:enabled:bg-light font-bold disabled:opacity-50 transition-all duration-300 ease-in-out`}
        disabled={
          selectedOption === null ||
          moreInfoLength < MIN_REASON_LENGTH ||
          isSubmitting
        }
      >
        {isSubmitting ? "Submitting..." : commentId ? "Report Comment" : "Flag Post"}
      </button>
    </form>
  );
}
