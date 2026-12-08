"use client";

import { useState } from "react";
import { IconCheck } from "@tabler/icons-react";

type PlanCardProps = {
  name: string;
  displayName: string;
  description: string | null;
  priceAudCents: number;
  features: Record<string, unknown> | null;
  stripePriceId: string | null;
  isCurrentPlan: boolean;
  onSubscribe: (priceId: string) => Promise<void>;
};

export default function PlanCard({
  name,
  displayName,
  description,
  priceAudCents,
  features,
  stripePriceId,
  isCurrentPlan,
  onSubscribe,
}: PlanCardProps) {
  const [isLoading, setIsLoading] = useState(false);

  const priceDisplay = (priceAudCents / 100).toFixed(2);

  const featureList = features
    ? Object.entries(features)
        .filter(([, value]) => value === true || typeof value === "string")
        .map(([key, value]) =>
          typeof value === "string" ? value : key.replace(/_/g, " "),
        )
    : [];

  const handleClick = async () => {
    if (!stripePriceId || isCurrentPlan) return;
    setIsLoading(true);
    try {
      await onSubscribe(stripePriceId);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className={`relative flex flex-col p-6 rounded-card-lg border-2 bg-sheet text-ink transition-colors duration-200 ease-out ${
        isCurrentPlan
          ? "border-coral-ink"
          : "border-rule hover:border-rule-strong"
      }`}
    >
      {isCurrentPlan && (
        <span className="absolute -top-3 left-4 px-3 py-0.5 bg-coral text-on-coral text-ui-xs font-semibold rounded-pill">
          Current Plan
        </span>
      )}

      <h3 className="font-reading text-xl font-semibold">{displayName}</h3>
      {description && (
        <p className="text-ui text-pencil mt-1">{description}</p>
      )}

      <div className="mt-4">
        <span className="font-reading text-3xl font-semibold">${priceDisplay}</span>
        <span className="text-ui text-pencil">/month</span>
      </div>

      {featureList.length > 0 && (
        <ul className="mt-4 space-y-2 flex-grow">
          {featureList.map((feature, i) => (
            <li key={i} className="flex items-center gap-2 text-ui">
              <IconCheck size={16} stroke={1.5} className="text-ink shrink-0" aria-hidden="true" />
              <span className="capitalize">{feature}</span>
            </li>
          ))}
        </ul>
      )}

      <button
        onClick={handleClick}
        disabled={isCurrentPlan || isLoading || !stripePriceId}
        className={`press mt-6 inline-flex h-11 w-full items-center justify-center px-4 rounded-pill text-ui-lg font-medium transition-colors duration-200 ease-out disabled:cursor-not-allowed ${
          isCurrentPlan
            ? "bg-sand text-ink"
            : "bg-coral text-on-coral hover:bg-coral/90 disabled:opacity-50"
        }`}
      >
        {isLoading
          ? "Redirecting..."
          : isCurrentPlan
            ? "Current Plan"
            : "Subscribe"}
      </button>
    </div>
  );
}
