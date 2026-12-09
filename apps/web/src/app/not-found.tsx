import type { Metadata } from "next";
import Link from "next/link";
import { IconMapQuestion } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";

export const metadata: Metadata = { title: "Not found | Ostracon", robots: { index: false } };

/** 404 (System): the page doesn't exist, or isn't yours to see. */
export default function NotFound() {
  return (
    <SystemPage>
      <div className="flex flex-col gap-6">
        <SystemHeading title="Nothing here" icon={<IconMapQuestion />}>
          <p>
            This page doesn&apos;t exist, or it was taken down, or it isn&apos;t shared with you. If someone sent you a
            link, they may need to check it.
          </p>
        </SystemHeading>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/explore">Go home</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/support">Get help</Link>
          </Button>
        </div>
      </div>
    </SystemPage>
  );
}
