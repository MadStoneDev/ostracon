"use client";

import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

type ErrorStateProps = {
  message?: string;
  onRetry?: () => void;
};

export default function ErrorState({
  message = "Something went wrong",
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <IconAlertTriangle size={40} stroke={1.5} className="text-pencil mb-3" aria-hidden="true" />
      <p className="text-ui-lg text-pencil mb-4">{message}</p>
      {onRetry && (
        <Button variant="accent" onClick={onRetry}>
          <IconRefresh size={18} stroke={1.5} aria-hidden="true" />
          Try Again
        </Button>
      )}
    </div>
  );
}
