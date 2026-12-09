"use client";

import * as React from "react";

import { useToast } from "@/hooks/use-toast";
import {
  otherAccountsUnread,
  signOutCurrentAccount,
  switchAccount as switchAccountAction,
} from "@/actions/account-actions";
import {
  ACCOUNT_CHANNEL,
  ADD_ACCOUNT_PATH,
  AFTER_SWITCH_PATH,
  isAnnouncement,
  shouldReloadFor,
  loadFresh,
  type AccountAnnouncement,
} from "@/lib/accounts/switching";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { browserPushToken } from "@/lib/push/browser";
import { CurrentAccountProvider, type Account } from "@/components/account/current-account";

/**
 * Multiple accounts on the web (DESIGN.md "Who am I posting as"). Wraps
 * CurrentAccountProvider with the switcher's functions:
 *
 * - switchAccount: the server swaps the session cookies, then the page loads
 *   again from scratch at the home feed, so nothing from the previous account
 *   (feeds, messages, realtime channels, drafts in memory) stays on screen.
 * - addAccount: SignIn in add mode; the current account stays signed in.
 * - signOutCurrent: signs out of the active account only; the most recently
 *   used other account takes over.
 * - Other tabs: every page load announces the active account on a
 *   BroadcastChannel, and a tab showing a different account reloads.
 * - Unread counts for the other accounts load on mount, when the menu opens,
 *   and every two minutes while the page is visible.
 */
export function AccountsProvider({
  userId,
  account,
  otherAccounts,
  canAdd,
  children,
}: {
  /** The signed-in user (set even before profile setup, when `account` is null). */
  userId: string | null;
  account: Account | null;
  otherAccounts: Account[];
  /** False when this deployment can't keep more than one account. */
  canAdd: boolean;
  children: React.ReactNode;
}) {
  const { toast } = useToast();
  const [unread, setUnread] = React.useState<Record<string, number>>({});
  const [switchingTo, setSwitchingTo] = React.useState<string | null>(null);
  const accountId = account?.id ?? null;
  const hasOthers = otherAccounts.length > 0;

  // Tabs agree on the active account (by user id: a new account in profile
  // setup has no `account` yet).
  React.useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(ACCOUNT_CHANNEL);
    channel.onmessage = (event) => {
      if (isAnnouncement(event.data) && shouldReloadFor(userId, event.data)) {
        window.location.reload();
      }
    };
    channel.postMessage({ type: "active", id: userId } satisfies AccountAnnouncement);
    return () => channel.close();
  }, [userId]);

  const refreshUnread = React.useCallback(() => {
    if (!accountId || !hasOthers) return;
    otherAccountsUnread()
      .then(setUnread)
      .catch(() => {});
  }, [accountId, hasOthers]);

  React.useEffect(() => {
    refreshUnread();
    if (!accountId || !hasOthers) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshUnread();
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [refreshUnread, accountId, hasOthers]);

  const others = React.useMemo(
    () => otherAccounts.map((a) => ({ ...a, unread: unread[a.id] ?? a.unread ?? 0 })),
    [otherAccounts, unread],
  );

  const announceAndGo = React.useCallback((path: string) => {
    // The other tabs reload when this one loads and announces; the new page
    // does that itself.
    loadFresh(path);
  }, []);

  const switchAccount = React.useCallback(
    async (id: string) => {
      if (switchingTo) return;
      setSwitchingTo(id);
      try {
        const result = await switchAccountAction(id);
        if (result.ok) {
          announceAndGo(AFTER_SWITCH_PATH);
          return;
        }
        toast({ title: "Couldn't switch", description: result.error, variant: "destructive" });
        if (result.signedOut) window.location.reload();
      } catch {
        toast({ title: "Couldn't switch", description: "Please try again.", variant: "destructive" });
      }
      setSwitchingTo(null);
    },
    [switchingTo, toast, announceAndGo],
  );

  const addAccount = React.useCallback(() => {
    loadFresh(ADD_ACCOUNT_PATH);
  }, []);

  const signOutCurrent = React.useCallback(async () => {
    setSwitchingTo("signing-out");
    try {
      const { next } = await signOutCurrentAccount(await browserPushToken());
      announceAndGo(next ? AFTER_SWITCH_PATH : "/");
    } catch {
      setSwitchingTo(null);
      toast({ title: "Couldn't sign out", description: "Please try again.", variant: "destructive" });
    }
  }, [announceAndGo, toast]);

  const signedIn = !!account;
  const limitReached = others.length + (signedIn ? 1 : 0) >= MAX_ACCOUNTS;

  return (
    <CurrentAccountProvider
      account={account}
      otherAccounts={others}
      switchAccount={signedIn && canAdd ? switchAccount : undefined}
      addAccount={signedIn && canAdd && !limitReached ? addAccount : undefined}
      signOutCurrent={signedIn ? signOutCurrent : undefined}
      limitReached={limitReached}
      switchingTo={switchingTo}
      refreshUnread={refreshUnread}
    >
      {children}
    </CurrentAccountProvider>
  );
}
