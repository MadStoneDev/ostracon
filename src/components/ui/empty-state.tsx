"use client";

import Link from "next/link";
import { IconMoodEmpty } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

type EmptyStateProps = {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
};

export default function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <div className="text-pencil mb-3" aria-hidden="true">
        {icon || <IconMoodEmpty size={40} stroke={1.5} />}
      </div>
      <h3 className="font-reading text-title font-medium text-ink mb-1">{title}</h3>
      {description && (
        <p className="text-ui text-pencil mb-4">{description}</p>
      )}
      {actionLabel && actionHref && (
        <Button asChild variant="accent">
          <Link href={actionHref}>{actionLabel}</Link>
        </Button>
      )}
      {actionLabel && onAction && !actionHref && (
        <Button variant="accent" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
