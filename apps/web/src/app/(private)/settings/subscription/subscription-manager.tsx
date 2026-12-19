"use client";

import { useSearchParams } from "next/navigation";
import PlanCard from "@/components/subscription/plan-card";
import type { UserSubscription } from "@/utils/subscription";
import { IconCheck, IconAlertCircle } from "@tabler/icons-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PLUS_COMING_SOON, PLUS_ON_SALE } from "@/lib/plus";

type Plan = {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  price_aud_cents: number;
  stripe_price_id: string | null;
  features: Record<string, unknown> | null;
};

type SubscriptionManagerProps = {
  plans: Plan[];
  currentSubscription: UserSubscription | null;
  hasStripeCustomer: boolean;
};

export default function SubscriptionManager({
  plans,
  currentSubscription,
  hasStripeCustomer,
}: SubscriptionManagerProps) {
  const searchParams = useSearchParams();
  const isSuccess = searchParams.get("success") === "true";
  const isCancelled = searchParams.get("cancelled") === "true";

  const handleSubscribe = async (priceId: string) => {
    const response = await fetch("/api/stripe/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId }),
    });

    const data = await response.json();
    if (data.url) {
      window.location.href = data.url;
    }
  };

  const handleManageBilling = async () => {
    const response = await fetch("/api/stripe/portal", {
      method: "POST",
    });

    const data = await response.json();
    if (data.url) {
      window.location.href = data.url;
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Success/Cancel banners */}
      {isSuccess && (
        <div className="flex items-center gap-2 p-4 rounded-card border border-rule-strong bg-sheet text-ui text-ink">
          <IconCheck size={20} stroke={1.5} aria-hidden="true" className="shrink-0" />
          <span>Subscription activated! Thank you for your support.</span>
        </div>
      )}

      {isCancelled && (
        <div className="flex items-center gap-2 p-4 rounded-card bg-amber-tint text-ui text-amber-ink">
          <IconAlertCircle size={20} stroke={1.5} aria-hidden="true" className="shrink-0" />
          <span>Checkout was cancelled. No charges were made.</span>
        </div>
      )}

      {/* Current subscription info */}
      {currentSubscription && (
        <div className="p-4 rounded-card border border-rule bg-sheet text-ink">
          <h2 className="font-reading text-lg font-semibold">
            {currentSubscription.granted
              ? "You have Ostracon+"
              : `Current Plan: ${currentSubscription.package_display_name || "Ostracon+"}`}
          </h2>
          {currentSubscription.granted ? (
            <p className="text-ui text-pencil mt-1">
              Given to you by the Ostracon team
              {currentSubscription.current_period_end
                ? `, until ${new Date(currentSubscription.current_period_end).toLocaleDateString()}.`
                : "."}
            </p>
          ) : (
            <>
              <p className="text-ui text-pencil mt-1">
                Status: <span className="capitalize font-medium">{currentSubscription.status}</span>
              </p>
              {currentSubscription.current_period_end && (
                <p className="text-ui text-pencil">
                  {currentSubscription.status === "active" ? "Renews" : "Expires"}:{" "}
                  {new Date(currentSubscription.current_period_end).toLocaleDateString()}
                </p>
              )}
            </>
          )}

          {hasStripeCustomer && !currentSubscription.granted && (
            <button
              onClick={handleManageBilling}
              className={cn(buttonVariants({ variant: "secondary" }), "mt-3")}
            >
              Manage Billing
            </button>
          )}
        </div>
      )}

      {/* Not on sale until Phase G (F.31): no plans, prices or buy buttons. */}
      {!PLUS_ON_SALE && !currentSubscription && <p className="text-ui text-pencil">{PLUS_COMING_SOON}</p>}

      {/* Plan cards */}
      {PLUS_ON_SALE && (
      <div>
        <h2 className="font-reading text-lg font-semibold text-ink mb-4">
          {currentSubscription ? "Change Plan" : "Choose a Plan"}
        </h2>

        {plans.length === 0 ? (
          <p className="text-ui text-pencil">
            No subscription plans available yet. Check back soon!
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => (
              <PlanCard
                key={plan.id}
                name={plan.name}
                displayName={plan.display_name}
                description={plan.description}
                priceAudCents={plan.price_aud_cents}
                features={plan.features}
                stripePriceId={plan.stripe_price_id}
                isCurrentPlan={
                  currentSubscription?.package_name === plan.name
                }
                onSubscribe={handleSubscribe}
              />
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
