import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import SignOutButton from "@/components/auth/sign-out-button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import { safeNext } from "@/lib/system-pages";

export const metadata: Metadata = {
  title: "Temporarily unavailable | Ostracon",
};

/**
 * Temporarily unavailable (System.dc.html, "We'll be right back."). Shown to people with a PIN while the PIN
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
    <SystemPage logo="inline">
      <div className="flex flex-col gap-3.5">
        <SystemHeading title="We'll be right back.">
          <p>Part of Ostracon is having a moment. Your posts and messages are safe. Try again in a minute.</p>
        </SystemHeading>
        <p className="text-ui text-pencil">
          We can&apos;t check your PIN lock right now, so we&apos;re keeping your account closed until we can.
        </p>
        <Button asChild size="lg" block className="h-[50px]">
          <Link href={retryHref} prefetch={false}>
            Try again
          </Link>
        </Button>
        <div className="flex items-center justify-between text-ui">
          <Link href="/support" className="tap-extend inline-flex min-h-tap items-center text-coral-ink hover:underline">
            Contact support
          </Link>
          <SignOutButton variant="ghost" size="sm" icon={false} className="h-11 px-0 text-ui font-normal text-pencil hover:bg-transparent hover:text-ink" />
        </div>
        <p className="text-ui-sm text-pencil">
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
