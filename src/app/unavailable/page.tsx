import type { Metadata } from "next";
import Link from "next/link";
import { IconCloudOff } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import SignOutButton from "@/components/auth/sign-out-button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import { safeNext } from "@/lib/system-pages";

export const metadata: Metadata = {
  title: "Temporarily unavailable | Ostracon",
};

/**
 * Temporarily unavailable (System). Shown to people with a PIN while the PIN
 * lock store (Valkey) is unreachable: we won't open the app without checking
 * the lock. Not a protected route, so the proxy never redirects away from it.
 */
export default async function UnavailablePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const retryHref = safeNext(next);

  return (
    <SystemPage>
      <div className="flex flex-col gap-6">
        <SystemHeading title="Ostracon is taking a breather" icon={<IconCloudOff />}>
          <p>
            We can&apos;t check your PIN lock right now, so we&apos;re keeping your account closed until we can. Nothing
            is lost. Please try again in a minute or two.
          </p>
        </SystemHeading>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href={retryHref} prefetch={false}>
              Try again
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/support">Support</Link>
          </Button>
          <SignOutButton size="lg" variant="ghost" />
        </div>
        <p className="text-ui text-pencil">
          Need to talk to someone now? Lifeline{" "}
          <a href="tel:131114" className="font-medium text-ink underline-offset-2 hover:underline">
            13 11 14
          </a>{" "}
          · Emergency{" "}
          <a href="tel:000" className="font-medium text-ink underline-offset-2 hover:underline">
            000
          </a>
        </p>
      </div>
    </SystemPage>
  );
}
