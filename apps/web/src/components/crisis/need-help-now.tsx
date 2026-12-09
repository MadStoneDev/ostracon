"use client";

import React, { useState } from "react";
import Link from "next/link";
import { IconHeartHandshake } from "@tabler/icons-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import CrisisResources from "@/components/crisis/crisis-resources";

/**
 * "Need help now?": opens the crisis panel (Lifeline 13 11 14, 000,
 * findahelpline.com) in a dialog. In the account menu and on the settings
 * page. Pass children to style the trigger; it is rendered as a button.
 */
export default function NeedHelpNow({
  className = "",
  children,
  onOpen,
}: {
  className?: string;
  children?: React.ReactNode;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <CrisisDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen?.();
      }}
      trigger={
        <button type="button" className={className}>
          {children ?? (
            <>
              <IconHeartHandshake size={18} />
              <span>Need help now?</span>
            </>
          )}
        </button>
      }
    />
  );
}

/** The crisis dialog on its own, for opening from a menu item. */
export function CrisisDialog({
  open,
  onOpenChange,
  trigger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-w-md rounded-card-lg bg-sheet text-ink">
        <DialogTitle className="font-reading text-title font-medium">Need help now?</DialogTitle>
        <DialogDescription className="sr-only">
          Crisis support lines you can contact any time.
        </DialogDescription>
        <CrisisResources context="help" className="" />
        <p className="text-ui-sm text-pencil">
          More support and ways to reach us are on the{" "}
          <Link
            href="/support"
            className="text-coral-ink underline underline-offset-2"
            onClick={() => onOpenChange(false)}
          >
            support page
          </Link>
          .
        </p>
      </DialogContent>
    </Dialog>
  );
}
