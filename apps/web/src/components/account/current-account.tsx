"use client";

import * as React from "react";

/**
 * Who am I posting as (DESIGN.md "Who am I posting as"). The signed-in
 * account's handle and avatar, for the composer chip, the reply boxes, the
 * desktop rail's account button and the Post button's accessible name.
 *
 * Multiple accounts (E.5): AccountsProvider (accounts-provider.tsx) fills
 * in the other accounts signed in on this browser and the switch, add and
 * sign-out functions, and every surface that shows "you" (the rail's account
 * button, the TopBar sheet, the composer chip, the reply and message boxes)
 * reads them from here. Switching reloads the page, so `account` is always
 * the active account.
 */
export type Account = {
  id: string;
  username: string;
  avatarUrl: string | null;
  /** Display name (migration 011), shown over the @handle in the switcher. */
  displayName?: string | null;
  /** Unread notifications and messages, for the switcher (E.5). */
  unread?: number;
  /** False for an account that hasn't finished profile setup. */
  ready?: boolean;
  /** Admin or moderator: the drawer and account menu show Admin. */
  staff?: boolean;
};

export type CurrentAccountValue = {
  account: Account | null;
  /** Other accounts signed in on this device (E.5). */
  otherAccounts: Account[];
  /** Switch to another signed-in account (E.5). */
  switchAccount?: (accountId: string) => void | Promise<void>;
  /** Sign in to another account without signing out of this one (E.5). */
  addAccount?: () => void;
  /** "Sign out of @handle": the active account only (E.5). */
  signOutCurrent?: () => void | Promise<void>;
  /** Five accounts are signed in: no room to add another. */
  limitReached?: boolean;
  /** The account being switched to, while it happens. */
  switchingTo?: string | null;
  /** Fetch the other accounts' unread counts again (the menu calls it on open). */
  refreshUnread?: () => void;
};

const CurrentAccountContext = React.createContext<CurrentAccountValue>({
  account: null,
  otherAccounts: [],
});

export function CurrentAccountProvider({
  account,
  otherAccounts = [],
  switchAccount,
  addAccount,
  signOutCurrent,
  limitReached,
  switchingTo,
  refreshUnread,
  children,
}: CurrentAccountValue & { otherAccounts?: Account[]; children: React.ReactNode }) {
  const value = React.useMemo(
    () => ({ account, otherAccounts, switchAccount, addAccount, signOutCurrent, limitReached, switchingTo, refreshUnread }),
    [account, otherAccounts, switchAccount, addAccount, signOutCurrent, limitReached, switchingTo, refreshUnread],
  );
  return <CurrentAccountContext.Provider value={value}>{children}</CurrentAccountContext.Provider>;
}

export function useCurrentAccount(): CurrentAccountValue {
  return React.useContext(CurrentAccountContext);
}

/** True when the switcher has somewhere to go (E.5). */
export function canSwitchAccounts(value: CurrentAccountValue): boolean {
  return !!value.switchAccount && (value.otherAccounts.length > 0 || !!value.addAccount);
}

export { postAsLabel, replyAsLabel, postingAsLine } from "@ostracon/shared/posting-as";
