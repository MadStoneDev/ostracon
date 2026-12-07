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
 * findahelpline.com) in a dialog. In the main menu and on the settings page.
 * Pass children to style the trigger; it is rendered as a button.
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen?.();
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className={className}>
          {children ?? (
            <>
              <IconHeartHandshake size={18} />
              <span>Need help now?</span>
            </>
          )}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md bg-white dark:bg-dark text-dark dark:text-light">
        <DialogTitle>Need help now?</DialogTitle>
        <DialogDescription className="sr-only">
          Crisis support lines you can contact any time.
        </DialogDescription>
        <CrisisResources context="help" className="" />
        <p className="text-xs opacity-70">
          More support and ways to reach us are on the{" "}
          <Link
            href="/support"
            className="underline"
            onClick={() => setOpen(false)}
          >
            support page
          </Link>
          .
        </p>
      </DialogContent>
    </Dialog>
  );
}
