"use client";

import { useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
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
        <p role="alert" className="text-ui text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!accepted || pending}
        className={buttonVariants({ variant: "accent", block: true })}
      >
        {pending ? "Saving..." : "Accept and continue"}
      </button>
    </form>
  );
}
