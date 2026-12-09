"use client";

import { useEffect } from "react";
import Link from "next/link";
import { IconMoodEmpty } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";

/** A page failed (System). The rest of the app still works. */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <SystemPage>
      <div className="flex flex-col gap-6">
        <SystemHeading title="Something went wrong" icon={<IconMoodEmpty />}>
          <p>That didn&apos;t load. It&apos;s not you: please try again.</p>
          {error.digest && <p className="mt-2 text-ui-sm">Reference: {error.digest}</p>}
        </SystemHeading>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button size="lg" onClick={() => reset()}>
            Try again
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/explore">Go home</Link>
          </Button>
        </div>
      </div>
    </SystemPage>
  );
}
