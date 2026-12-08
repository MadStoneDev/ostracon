"use client";

import * as React from "react";
import { IconCheck, IconLoader2, IconLogout, IconUserPlus } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { useCurrentAccount } from "@/components/account/current-account";
import { AccountRowBody, UnreadPill } from "@/components/account/account-menu";
import { signOutEveryAccount } from "@/actions/account-actions";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { browserPushToken } from "@/lib/push/browser";
import { signOutLabel, loadFresh } from "@/lib/accounts/switching";

/** The list on Settings → Signed-in accounts. */
export default function SignedInAccounts() {
  const { account, otherAccounts, switchAccount, addAccount, signOutCurrent, limitReached, switchingTo, refreshUnread } =
    useCurrentAccount();
  const [confirmAll, setConfirmAll] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    refreshUnread?.();
  }, [refreshUnread]);

  if (!account) return null;
  const multi = !!switchAccount;
  const total = 1 + otherAccounts.length;

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-card border border-rule bg-sheet">
        <li className="flex min-h-[60px] items-center gap-3 px-4 py-2" aria-current="true">
          <AccountRowBody account={account} detail="Current account · this browser" />
          <IconCheck size={20} className="text-coral-ink" aria-label="Current account" />
        </li>
        {otherAccounts.map((a) => (
          <li key={a.id} className="flex min-h-[60px] items-center gap-3 px-4 py-2">
            <AccountRowBody account={a} detail={a.ready === false ? "Finish setting up" : "Signed in"} />
            <UnreadPill count={a.unread} />
            <Button
              variant="secondary"
              size="sm"
              disabled={!!switchingTo}
              onClick={() => switchAccount?.(a.id)}
              aria-label={`Switch to @${a.username}`}
            >
              {switchingTo === a.id ? <IconLoader2 className="animate-spin" aria-hidden="true" /> : null}
              Switch
            </Button>
          </li>
        ))}
      </ul>

      <p className="text-ui-sm text-pencil">
        {total} of {MAX_ACCOUNTS} accounts. Switching opens the new account fresh, so nothing from the other one stays
        on screen.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {multi && (
          <Button variant="secondary" onClick={addAccount} disabled={!addAccount || !!switchingTo}>
            <IconUserPlus aria-hidden="true" />
            {limitReached ? `${MAX_ACCOUNTS} accounts is the most` : "Add another account"}
          </Button>
        )}
        <Button variant="secondary" onClick={() => signOutCurrent?.()} disabled={!!switchingTo}>
          <IconLogout aria-hidden="true" />
          {signOutLabel(account.username, total > 1)}
        </Button>
        {total > 1 && (
          <Button variant="ghost" onClick={() => setConfirmAll(true)} disabled={!!switchingTo || busy}>
            Sign out of all accounts
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Sign out of all accounts?"
        description={`You'll be signed out of all ${total} accounts on this browser.`}
        confirmLabel="Sign out of all"
        isLoading={busy}
        onConfirm={async () => {
          setBusy(true);
          await signOutEveryAccount(await browserPushToken());
          loadFresh("/");
        }}
      />
    </div>
  );
}
