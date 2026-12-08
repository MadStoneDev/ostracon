"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconCheck,
  IconHeartHandshake,
  IconLifebuoy,
  IconLock,
  IconLogout,
  IconSettings,
  IconUser,
  IconUserPlus,
} from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/client";
import { Avatar } from "@/components/ui/avatar";
import { MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { CrisisDialog } from "@/components/crisis/need-help-now";
import { useCurrentAccount } from "@/components/account/current-account";

/**
 * What the account menu does: profile, settings, help, the crisis lines,
 * locking (if a PIN is set) and signing out. Shared by the phone TopBar's
 * avatar menu and the desktop rail's account button.
 */
export function useAccountActions(signedIn: boolean) {
  const router = useRouter();
  const [hasPin, setHasPin] = useState(false);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    fetch("/api/pin/check-pin")
      .then((r) => r.json())
      .then(({ hasPin }) => !cancelled && setHasPin(!!hasPin))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const lock = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/pin/lock", { method: "POST" });
      if (response.ok) router.push("/locked");
      else setBusy(false);
    } catch {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    await createClient().auth.signOut();
    router.refresh();
    router.push("/");
  };

  return { hasPin, busy, lock, signOut, crisisOpen, setCrisisOpen, go: router.push };
}

/**
 * The menu's items. The switcher section (other accounts, add an account)
 * appears once E.5 provides them through CurrentAccountProvider.
 */
export function AccountMenuItems({
  actions,
  showSwitcher = true,
}: {
  actions: ReturnType<typeof useAccountActions>;
  showSwitcher?: boolean;
}) {
  const { account, otherAccounts, switchAccount, addAccount } = useCurrentAccount();
  const switching = showSwitcher && !!switchAccount;

  return (
    <>
      {switching && (
        <>
          <MenuLabel>Switch account</MenuLabel>
          {account && (
            <MenuItem
              icon={<Avatar src={account.avatarUrl} name={account.username} size="sm" />}
              aria-current="true"
              disabled
            >
              <span className="flex items-center justify-between gap-2">
                @{account.username}
                <IconCheck className="text-coral-ink" aria-label="Current account" />
              </span>
            </MenuItem>
          )}
          {otherAccounts.map((a) => (
            <MenuItem
              key={a.id}
              icon={<Avatar src={a.avatarUrl} name={a.username} size="sm" />}
              onSelect={() => switchAccount?.(a.id)}
            >
              <span className="flex items-center justify-between gap-2">
                @{a.username}
                {!!a.unread && (
                  <span className="rounded-pill bg-sand px-1.5 text-ui-xs font-semibold tabular-nums">
                    {a.unread}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </span>
            </MenuItem>
          ))}
          {addAccount && (
            <MenuItem icon={<IconUserPlus />} onSelect={addAccount}>
              Add another account
            </MenuItem>
          )}
          <MenuSeparator />
        </>
      )}
      <MenuItem icon={<IconUser />} onSelect={() => actions.go("/profile")}>
        {account ? `@${account.username}` : "Profile"}
      </MenuItem>
      <MenuItem icon={<IconSettings />} onSelect={() => actions.go("/settings")}>
        Settings
      </MenuItem>
      <MenuItem icon={<IconLifebuoy />} onSelect={() => actions.go("/support")}>
        Help
      </MenuItem>
      <MenuItem icon={<IconHeartHandshake />} onSelect={() => actions.setCrisisOpen(true)}>
        Need help now?
      </MenuItem>
      <MenuSeparator />
      {actions.hasPin && (
        <MenuItem icon={<IconLock />} onSelect={actions.lock}>
          Lock Ostracon
        </MenuItem>
      )}
      <MenuItem icon={<IconLogout />} onSelect={actions.signOut}>
        {switching && account ? `Sign out of @${account.username}` : "Sign out"}
      </MenuItem>
    </>
  );
}

/** The crisis dialog the menu opens (render it outside the menu). */
export function AccountCrisisDialog({ actions }: { actions: ReturnType<typeof useAccountActions> }) {
  return <CrisisDialog open={actions.crisisOpen} onOpenChange={actions.setCrisisOpen} />;
}
