"use client";

import * as React from "react";
import {
  IconCheck,
  IconChevronRight,
  IconHeartHandshake,
  IconLifebuoy,
  IconLoader2,
  IconLock,
  IconLogout,
  IconSettings,
  IconUser,
  IconUserPlus,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useCurrentAccount } from "@/components/account/current-account";
import {
  AccountCrisisDialog,
  AccountRowBody,
  UnreadPill,
  useAccountActions,
} from "@/components/account/account-menu";
import { signOutLabel } from "@/lib/accounts/switching";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";

const row =
  "press flex min-h-[52px] w-full items-center gap-3 rounded-field-lg px-3 text-left text-ui-lg text-ink hover:bg-sand disabled:pointer-events-none disabled:opacity-50 [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-pencil";

/**
 * The phone TopBar's avatar sheet (Accounts): every account signed in on
 * this browser (the current one ticked, the others with their unread
 * counts), "Add another account", the account links, and "Sign out of
 * @handle", which signs out of the current account only.
 */
export function AccountSheet({ triggerClassName }: { triggerClassName?: string }) {
  const ctx = useCurrentAccount();
  const { account, otherAccounts, switchAccount, addAccount, limitReached, switchingTo, refreshUnread } = ctx;
  const actions = useAccountActions(!!account);
  const [open, setOpen] = React.useState(false);
  const multi = !!switchAccount;
  const othersUnread = otherAccounts.some((a) => (a.unread ?? 0) > 0);

  const go = (path: string) => {
    setOpen(false);
    actions.go(path);
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) refreshUnread?.();
        }}
      >
        <SheetTrigger
          className={cn("relative", triggerClassName)}
          aria-label={
            account
              ? `Account: @${account.username}${othersUnread ? " (another account has unread items)" : ""}`
              : "Account menu"
          }
          disabled={actions.busy}
        >
          <Avatar src={account?.avatarUrl} name={account?.username || "You"} size="sm" />
          {othersUnread && (
            <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-3 rounded-full border-2 border-paper bg-coral" />
          )}
        </SheetTrigger>
        <SheetContent title={multi ? "Accounts" : "Your account"} hideTitle={!multi}>
          <div className="flex flex-col gap-1">
            {account && (
              <div
                className="flex min-h-[60px] items-center gap-3 rounded-card border border-rule bg-paper px-3"
                aria-current="true"
              >
                <Avatar src={account.avatarUrl} name={account.username} size="md" />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-ui-lg font-semibold">@{account.username}</span>
                  <span className="text-ui-xs text-pencil">Current account</span>
                </span>
                <IconCheck size={20} className="text-coral-ink" aria-label="Current account" />
              </div>
            )}

            {multi && (
              <ul className="flex flex-col" aria-label="Other accounts on this browser">
                {otherAccounts.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={row}
                      disabled={!!switchingTo}
                      onClick={() => switchAccount?.(a.id)}
                      aria-label={`Switch to @${a.username}${a.unread ? `, ${a.unread} unread` : ""}`}
                    >
                      <AccountRowBody
                        account={a}
                        detail={a.ready === false ? "Finish setting up" : "Tap to switch"}
                      />
                      {switchingTo === a.id ? (
                        <IconLoader2 className="animate-spin" aria-hidden="true" />
                      ) : (
                        <UnreadPill count={a.unread} />
                      )}
                    </button>
                  </li>
                ))}
                <li>
                  {addAccount ? (
                    <button type="button" className={row} onClick={addAccount}>
                      <span className="grid size-9 place-items-center rounded-full border border-dashed border-rule-strong">
                        <IconUserPlus size={18} className="text-pencil" aria-hidden="true" />
                      </span>
                      Add another account
                    </button>
                  ) : limitReached ? (
                    <p className="px-3 py-2 text-ui-sm text-pencil">
                      You&apos;re signed in to {MAX_ACCOUNTS} accounts, the most for one browser. Sign out of
                      one to add another.
                    </p>
                  ) : null}
                </li>
              </ul>
            )}

            <div className="my-2 h-px bg-rule" />

            <button type="button" className={row} onClick={() => go("/profile")}>
              <IconUser aria-hidden="true" />
              <span className="flex-1">Your profile</span>
              <IconChevronRight aria-hidden="true" />
            </button>
            <button type="button" className={row} onClick={() => go("/settings")}>
              <IconSettings aria-hidden="true" />
              <span className="flex-1">Settings</span>
              <IconChevronRight aria-hidden="true" />
            </button>
            <button type="button" className={row} onClick={() => go("/support")}>
              <IconLifebuoy aria-hidden="true" />
              <span className="flex-1">Help</span>
              <IconChevronRight aria-hidden="true" />
            </button>
            <button
              type="button"
              className={row}
              onClick={() => {
                setOpen(false);
                actions.setCrisisOpen(true);
              }}
            >
              <IconHeartHandshake aria-hidden="true" />
              <span className="flex-1">Need help now?</span>
            </button>

            <div className="my-2 h-px bg-rule" />

            {actions.hasPin && (
              <button type="button" className={row} onClick={actions.lock} disabled={actions.busy}>
                <IconLock aria-hidden="true" />
                Lock Ostracon
              </button>
            )}
            <button type="button" className={row} onClick={actions.signOut} disabled={actions.busy}>
              <IconLogout aria-hidden="true" />
              {signOutLabel(account?.username, multi)}
              {switchingTo === "signing-out" && <IconLoader2 className="ml-auto animate-spin" aria-hidden="true" />}
            </button>
            {multi && otherAccounts.length > 0 && (
              <p className="px-3 pt-1 text-ui-sm text-pencil">
                Your other accounts stay signed in.
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <AccountCrisisDialog actions={actions} />
    </>
  );
}
