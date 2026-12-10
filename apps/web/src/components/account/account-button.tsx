"use client";

import { IconSelector } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuContent, MenuTrigger } from "@/components/ui/menu";
import { useCurrentAccount } from "@/components/account/current-account";
import {
  AccountCrisisDialog,
  AccountMenuItems,
  useAccountActions,
} from "@/components/account/account-menu";
import { personName } from "@ostracon/shared/display-name";

/**
 * The account button at the bottom of the desktop rail (Desktop.dc.html):
 * the current account's avatar and handle, and the up/down chevron. It opens
 * the account menu upwards, with the switcher (other accounts and their
 * unread counts, "Add another account") at the top, then the same items as
 * the phone's side drawer, "Sign out of @handle" and the version.
 * A coral dot means another account has something unread.
 */
export function AccountButton({ className, version }: { className?: string; version?: string }) {
  const { account, otherAccounts, refreshUnread } = useCurrentAccount();
  const actions = useAccountActions(!!account);
  if (!account) return null;
  const othersUnread = otherAccounts.some((a) => (a.unread ?? 0) > 0);

  return (
    <>
      <Menu onOpenChange={(open) => open && refreshUnread?.()}>
        <MenuTrigger
          disabled={actions.busy}
          aria-label={`Account: @${account.username}${othersUnread ? " (another account has unread items)" : ""}`}
          className={cn(
            "press flex min-h-[60px] w-full items-center gap-2.5 rounded-card border border-rule bg-sheet px-2.5 py-2 text-left",
            "hover:bg-sand data-[state=open]:bg-sand",
            className,
          )}
        >
          <span className="relative">
            <Avatar src={account.avatarUrl} name={account.username} size="md" />
            {othersUnread && (
              <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-sheet bg-coral" />
            )}
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-ui font-semibold">{personName(account.displayName, account.username)}</span>
            <span className="truncate text-ui-xs text-pencil">
              {otherAccounts.length > 0 ? "Switch account" : "Account and settings"}
            </span>
          </span>
          <IconSelector size={18} className="shrink-0 text-pencil" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent side="top" align="start" className="w-[max(var(--radix-dropdown-menu-trigger-width),17rem)]">
          <AccountMenuItems actions={actions} version={version} />
        </MenuContent>
      </Menu>
      <AccountCrisisDialog actions={actions} />
    </>
  );
}
