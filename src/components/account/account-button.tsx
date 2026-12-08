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

/**
 * The account button at the bottom of the desktop rail (Desktop.dc.html):
 * the current account's avatar, handle, and the up/down chevron. It opens
 * the account menu upwards. The multi-account switcher (E.5) appears at the
 * top of that menu once CurrentAccountProvider is given other accounts and
 * a switchAccount function; nothing here needs to change for it.
 */
export function AccountButton({ className }: { className?: string }) {
  const { account } = useCurrentAccount();
  const actions = useAccountActions(!!account);
  if (!account) return null;

  return (
    <>
      <Menu>
        <MenuTrigger
          disabled={actions.busy}
          aria-label={`Account: @${account.username}`}
          className={cn(
            "press flex min-h-[60px] w-full items-center gap-2.5 rounded-card border border-rule bg-sheet px-2.5 py-2 text-left",
            "hover:bg-sand data-[state=open]:bg-sand",
            className,
          )}
        >
          <Avatar src={account.avatarUrl} name={account.username} size="md" />
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-ui font-semibold">@{account.username}</span>
            <span className="truncate text-ui-xs text-pencil">Account and settings</span>
          </span>
          <IconSelector size={18} className="shrink-0 text-pencil" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent side="top" align="start" className="w-[var(--radix-dropdown-menu-trigger-width)]">
          <AccountMenuItems actions={actions} />
        </MenuContent>
      </Menu>
      <AccountCrisisDialog actions={actions} />
    </>
  );
}
