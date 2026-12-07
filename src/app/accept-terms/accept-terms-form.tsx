"use client";

import { useState, useTransition } from "react";
import TermsCheckbox from "@/components/legal/terms-checkbox";
import { acceptCurrentTerms } from "./actions";

export default function AcceptTermsForm({ next }: { next: string }) {
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const result = await acceptCurrentTerms({ accepted, next });
      // Only returns on failure; success redirects.
      if (result && !result.success) setError(result.error);
    });
  };

  return (
    <form onSubmit={submit} className="mt-6 grid gap-4 max-w-md">
      <TermsCheckbox
        checked={accepted}
        onChange={setAccepted}
        disabled={pending}
      />
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-500">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!accepted || pending}
        className="w-full py-2 px-4 rounded-md text-sm font-medium text-white bg-primary hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-50"
      >
        {pending ? "Saving..." : "Accept and continue"}
      </button>
    </form>
  );
}
