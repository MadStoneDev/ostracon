"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconCheck,
  IconHeartHandshake,
  IconLifebuoy,
  IconLoader2,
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
import { useCurrentAccount, type Account } from "@/components/account/current-account";
import { signOutLabel, unreadBadge, loadFresh } from "@/lib/accounts/switching";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { personName } from "@ostracon/shared/display-name";
import { wipeActiveWebCache } from "@/lib/view-cache";

/**
 * What the account menu does: switch accounts, add one, profile, settings,
 * help, the crisis lines, locking (if a PIN is set) and signing out of the
 * active account. Shared by the desktop rail's account button (a menu) and
 * the phone TopBar's account sheet.
 */
export function useAccountActions(signedIn: boolean) {
  const router = useRouter();
  const ctx = useCurrentAccount();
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
      if (response.ok) loadFresh("/locked");
      else setBusy(false);
    } catch {
      setBusy(false);
    }
  };

  /** Signs out of the active account only; another signed-in account takes over. */
  const signOut = async () => {
    setBusy(true);
    wipeActiveWebCache();
    if (ctx.signOutCurrent) {
      await ctx.signOutCurrent();
      return;
    }
    await createClient().auth.signOut({ scope: "local" });
    loadFresh("/");
  };

  return {
    hasPin,
    busy: busy || !!ctx.switchingTo,
    lock,
    signOut,
    crisisOpen,
    setCrisisOpen,
    go: router.push,
  };
}

/** "3" or "99+" on another account, with the words for screen readers. */
export function UnreadPill({ count }: { count?: number }) {
  const badge = unreadBadge(count);
  if (!badge) return null;
  return (
    <span className="inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-pill bg-coral px-1.5 text-ui-xs font-semibold tabular-nums text-on-coral">
      {badge}
      <span className="sr-only"> unread</span>
    </span>
  );
}

/** Avatar, @handle and a second line, as in Desktop.dc.html's switcher. */
export function AccountRowBody({
  account,
  detail,
}: {
  account: Account;
  detail?: string;
}) {
  return (
    <>
      <Avatar src={account.avatarUrl} name={account.username} size="sm" className="size-9" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate font-semibold">{personName(account.displayName, account.username)}</span>
        {detail && <span className="truncate text-ui-xs text-pencil">{detail}</span>}
      </span>
    </>
  );
}

/**
 * The menu's items (desktop rail). The switcher section shows whenever this
 * browser can keep more than one account.
 */
export function AccountMenuItems({
  actions,
  showSwitcher = true,
}: {
  actions: ReturnType<typeof useAccountActions>;
  showSwitcher?: boolean;
}) {
  const { account, otherAccounts, switchAccount, addAccount, limitReached, switchingTo } = useCurrentAccount();
  const switching = showSwitcher && !!account && !!switchAccount;

  return (
    <>
      {switching && account && (
        <>
          <MenuLabel>Switch account</MenuLabel>
          <MenuItem
            role="menuitemradio"
            aria-checked="true"
            onSelect={(e) => e.preventDefault()}
            className="min-h-[52px] gap-2.5"
          >
            <span className="flex items-center gap-2.5">
              <AccountRowBody account={account} detail="Current account" />
              <IconCheck className="!text-coral-ink" aria-label="Current account" />
            </span>
          </MenuItem>
          {otherAccounts.map((a) => (
            <MenuItem
              key={a.id}
              role="menuitemradio"
              aria-checked="false"
              disabled={!!switchingTo}
              onSelect={() => switchAccount?.(a.id)}
              className="min-h-[52px] gap-2.5"
            >
              <span className="flex items-center gap-2.5">
                <AccountRowBody account={a} detail={a.ready === false ? "Finish setting up" : "Switch to this account"} />
                {switchingTo === a.id ? (
                  <IconLoader2 className="animate-spin" aria-label="Switching" />
                ) : (
                  <UnreadPill count={a.unread} />
                )}
              </span>
            </MenuItem>
          ))}
          {addAccount ? (
            <MenuItem icon={<IconUserPlus />} onSelect={addAccount}>
              Add another account
            </MenuItem>
          ) : limitReached ? (
            <p className="px-3 py-2 text-ui-sm text-pencil">
              You&apos;re signed in to {MAX_ACCOUNTS} accounts, the most for one browser.
            </p>
          ) : null}
          <MenuSeparator />
        </>
      )}
      <MenuItem icon={<IconUser />} onSelect={() => actions.go("/profile")}>
        {account ? `Your profile` : "Profile"}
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
        {signOutLabel(account?.username, switching)}
      </MenuItem>
    </>
  );
}

/** The crisis dialog the menu opens (render it outside the menu). */
export function AccountCrisisDialog({ actions }: { actions: ReturnType<typeof useAccountActions> }) {
  return <CrisisDialog open={actions.crisisOpen} onOpenChange={actions.setCrisisOpen} />;
}
