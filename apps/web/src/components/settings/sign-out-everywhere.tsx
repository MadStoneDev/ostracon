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
import { SIGN_OUT_EVERYWHERE } from "@ostracon/shared/account-copy";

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
        title={SIGN_OUT_EVERYWHERE.section}
        footer={SIGN_OUT_EVERYWHERE.footer}
      >
        <SettingsLinkRow
          label={SIGN_OUT_EVERYWHERE.label}
          hint={SIGN_OUT_EVERYWHERE.hint(handle)}
          icon={<IconDevicesX aria-hidden="true" />}
          onClick={() => setOpen(true)}
          danger
          disabled={busy}
        />
      </SettingsSection>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => !busy && setOpen(next)}
        title={SIGN_OUT_EVERYWHERE.title}
        description={SIGN_OUT_EVERYWHERE.body(handle, otherAccounts.length > 0, "browser")}
        confirmLabel={SIGN_OUT_EVERYWHERE.confirm}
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
          toast({ title: SIGN_OUT_EVERYWHERE.failed, variant: "destructive" });
        }}
      />
    </>
  );
}
