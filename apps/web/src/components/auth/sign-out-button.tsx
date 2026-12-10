"use client";

import { useState } from "react";
import { IconLogout } from "@tabler/icons-react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { signOutCurrentAccount } from "@/actions/account-actions";
import { browserPushToken } from "@/lib/push/browser";
import { AFTER_SWITCH_PATH, loadFresh } from "@/lib/accounts/switching";
import { wipeActiveWebCache } from "@/lib/view-cache";

/**
 * Signs out of the active account only (other accounts on this browser stay
 * signed in and the most recent takes over), then loads the page from
 * scratch. Works for restricted accounts, setup and the lock screen too.
 */
export default function SignOutButton({
  className = "",
  label = "Sign out",
  variant = "secondary",
  size = "md",
  icon = true,
}: {
  className?: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  /** False for a text link ("Forgot PIN? Sign in again" on the lock screen). */
  icon?: boolean;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      loading={busy}
      className={className}
      onClick={async () => {
        setBusy(true);
        // What this account saw on this tab goes too (F.20).
        wipeActiveWebCache();
        try {
          const { next } = await signOutCurrentAccount(await browserPushToken());
          loadFresh(next ? AFTER_SWITCH_PATH : "/");
        } catch {
          setBusy(false);
        }
      }}
    >
      {!busy && icon && <IconLogout aria-hidden="true" />}
      {busy ? "Signing out…" : label}
    </Button>
  );
}
