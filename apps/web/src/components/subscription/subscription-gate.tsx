"use client";

import Link from "next/link";
import { IconLock } from "@tabler/icons-react";
import { buttonVariants } from "@/components/ui/button";

type SubscriptionGateProps = {
  isSubscribed: boolean;
  children: React.ReactNode;
  featureName?: string;
};

/**
 * Wraps premium content. Shows an upgrade prompt if the user isn't subscribed.
 */
export default function SubscriptionGate({
  isSubscribed,
  children,
  featureName = "This feature",
}: SubscriptionGateProps) {
  if (isSubscribed) {
    return <>{children}</>;
  }

  return (
    <div className="flex flex-col items-center justify-center p-8 text-center rounded-card-lg border-2 border-dashed border-rule-strong bg-sheet text-ink">
      <IconLock size={40} stroke={1.5} className="text-pencil mb-3" aria-hidden="true" />
      <h3 className="font-reading text-lg font-semibold mb-1">Premium Feature</h3>
      <p className="text-ui text-pencil mb-4">
        {featureName} requires an active subscription.
      </p>
      <Link
        href="/settings/subscription"
        className={buttonVariants({ variant: "accent" })}
      >
        View Plans
      </Link>
    </div>
  );
}
