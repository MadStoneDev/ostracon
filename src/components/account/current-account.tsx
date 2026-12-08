"use client";

import * as React from "react";

/**
 * Who am I posting as (DESIGN.md "Who am I posting as"). The signed-in
 * account's handle and avatar, for the composer chip, the reply boxes, the
 * desktop rail's account button and the Post button's accessible name.
 *
 * Multiple accounts (E.5) plug in here: the root layout passes the other
 * signed-in accounts and a switch function, and every surface that shows
 * "you" (AccountButton, the composer chip) picks them up. Until then
 * `otherAccounts` is empty and `switchAccount` is undefined, and those
 * surfaces render without the switcher.
 */
export type Account = {
  id: string;
  username: string;
  avatarUrl: string | null;
  /** Unread notifications and messages, for the switcher (E.5). */
  unread?: number;
};

export type CurrentAccountValue = {
  account: Account | null;
  /** Other accounts signed in on this device (E.5). */
  otherAccounts: Account[];
  /** Switch to another signed-in account (E.5). */
  switchAccount?: (accountId: string) => void | Promise<void>;
  /** Sign in to another account without signing out of this one (E.5). */
  addAccount?: () => void;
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
  children,
}: CurrentAccountValue & { otherAccounts?: Account[]; children: React.ReactNode }) {
  const value = React.useMemo(
    () => ({ account, otherAccounts, switchAccount, addAccount }),
    [account, otherAccounts, switchAccount, addAccount],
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

export { postAsLabel, replyAsLabel, postingAsLine } from "@/lib/posting-as";
