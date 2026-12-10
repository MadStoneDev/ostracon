"use client";

import * as React from "react";
import { IconDevicesX } from "@tabler/icons-react";

import ConfirmDialog from "@/components/ui/confirm-dialog";
import { SettingsLinkRow, SettingsSection } from "@/components/settings/settings-ui";
import { useCurrentAccount } from "@/components/account/current-account";
import { signOutEverywhere } from "@/actions/account-actions";
import { AFTER_SWITCH_PATH, loadFresh } from "@/lib/accounts/switching";
import { wipeActiveWebCache } from "@/lib/view-cache";
import { toast } from "@/hooks/use-toast";

/**
 * Settings → Security → "Sign out everywhere": ends every session of this
 * account on every device (browsers and the apps), after a confirm step.
 * Other accounts signed in on this browser are left alone.
 */
export default function SignOutEverywhere() {
  const { account, otherAccounts } = useCurrentAccount();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const handle = account?.username ? `@${account.username}` : "this account";

  return (
    <>
      <SettingsSection
        title="Sessions"
        footer="Lost a phone, or signed in on a computer that isn't yours? This signs you out there too. You'll need to sign in again on this device."
      >
        <SettingsLinkRow
          label="Sign out everywhere"
          hint={`Every device signed in to ${handle}`}
          icon={<IconDevicesX aria-hidden="true" />}
          onClick={() => setOpen(true)}
          danger
          disabled={busy}
        />
      </SettingsSection>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => !busy && setOpen(next)}
        title="Sign out everywhere?"
        description={
          `${handle} will be signed out on every device, this one included, and push notifications to them will stop.` +
          (otherAccounts.length > 0 ? " Your other accounts on this browser stay signed in." : "")
        }
        confirmLabel="Sign out everywhere"
        variant="destructive"
        isLoading={busy}
        onConfirm={async () => {
          setBusy(true);
          wipeActiveWebCache();
          try {
            const result = await signOutEverywhere();
            if (result.ok) {
              loadFresh(result.next ? AFTER_SWITCH_PATH : "/");
              return;
            }
          } catch {
            // fall through
          }
          setBusy(false);
          toast({ title: "Couldn't sign out everywhere", description: "Please try again.", variant: "destructive" });
        }}
      />
    </>
  );
}
