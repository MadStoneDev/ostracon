"use client";

import * as React from "react";
import Link from "next/link";
import { IconLoader2 } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { switchAccount } from "@/actions/account-actions";
import { loadFresh } from "@/lib/accounts/switching";

/** /switch: switches to the account a push was for, then opens the push. */
export function SwitchingPanel({ to, next }: { to: string; next: string }) {
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    switchAccount(to)
      .then((result) => {
        if (result.ok) loadFresh(next);
        else setError(result.error);
      })
      .catch(() => setError("We couldn't switch accounts. Please try again."));
  }, [to, next]);

  if (error) {
    return (
      <div className="flex flex-col gap-4 text-center">
        <h1 className="font-reading text-h2 font-medium">Couldn&apos;t switch accounts</h1>
        <p role="alert" className="text-ui-lg text-pencil">
          {error}
        </p>
        <Button asChild className="mx-auto">
          <Link href="/explore">Go to your feed</Link>
        </Button>
      </div>
    );
  }

  return (
    <div role="status" className="flex flex-col items-center gap-3 text-center">
      <IconLoader2 size={28} className="animate-spin text-pencil motion-reduce:animate-none" aria-hidden="true" />
      <p className="text-ui-lg text-pencil">Switching account…</p>
    </div>
  );
}
