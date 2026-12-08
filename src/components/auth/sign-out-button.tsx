"use client";

import { useState } from "react";
import { IconLogout } from "@tabler/icons-react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { signOutCurrentAccount } from "@/actions/account-actions";
import { browserPushToken } from "@/lib/push/browser";
import { AFTER_SWITCH_PATH, loadFresh } from "@/lib/accounts/switching";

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
}: {
  className?: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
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
        try {
          const { next } = await signOutCurrentAccount(await browserPushToken());
          loadFresh(next ? AFTER_SWITCH_PATH : "/");
        } catch {
          setBusy(false);
        }
      }}
    >
      {!busy && <IconLogout aria-hidden="true" />}
      {busy ? "Signing out…" : label}
    </Button>
  );
}
