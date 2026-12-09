"use client";

import * as React from "react";
import { IconCheck, IconLoader2, IconPlus } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useCurrentAccount, type Account } from "@/components/account/current-account";
import {
  AccountCrisisDialog,
  UnreadPill,
  useAccountActions,
} from "@/components/account/account-menu";
import { signOutLabel } from "@/lib/accounts/switching";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { personName } from "@ostracon/shared/display-name";

const row =
  "press flex min-h-[60px] w-full items-center gap-3 rounded-field-lg px-2.5 py-1.5 text-left text-ui-lg text-ink hover:bg-sand disabled:pointer-events-none disabled:opacity-50";
const link =
  "press flex min-h-12 w-full items-center rounded-field-lg px-2.5 text-left text-ui-lg text-ink hover:bg-sand disabled:pointer-events-none disabled:opacity-50";

/** The account's one name (display name, else @handle), and any detail line. */
function AccountLines({ account, detail }: { account: Account; detail?: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
      <span className="truncate text-ui-lg font-semibold">{personName(account.displayName, account.username)}</span>
      {detail ? <span className="truncate text-ui-sm text-pencil">{detail}</span> : null}
    </span>
  );
}

/**
 * The phone TopBar's avatar sheet (Accounts.dc.html): "Accounts", every
 * account signed in on this browser as a radio list (the current one on
 * sand with a tick, the others with their unread counts), "Add another
 * account", then the account links and "Sign out of @handle", which signs
 * out of the current account only. Lock Ostracon shows when a PIN is set.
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
              ? `Accounts: @${account.username}${othersUnread ? " (another account has unread items)" : ""}`
              : "Account menu"
          }
          disabled={actions.busy}
        >
          <Avatar src={account?.avatarUrl} name={account?.username || "You"} size="sm" />
          {othersUnread && (
            <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-3 rounded-full border-2 border-paper bg-coral" />
          )}
        </SheetTrigger>
        <SheetContent title="Accounts">
          <div className="flex flex-col gap-1">
            {account && (
              <div role="radiogroup" aria-label="Switch account" className="flex flex-col gap-1">
                <div role="radio" aria-checked="true" className={cn(row, "bg-sand hover:bg-sand")}>
                  <Avatar src={account.avatarUrl} name={account.username} size="md" className="size-11" />
                  <AccountLines account={account} />
                  <IconCheck size={20} className="shrink-0 text-coral-ink" aria-hidden="true" />
                </div>
                {multi &&
                  otherAccounts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked="false"
                      className={row}
                      disabled={!!switchingTo}
                      onClick={() => switchAccount?.(a.id)}
                      aria-label={`Switch to @${a.username}${a.unread ? `, ${a.unread} unread` : ""}`}
                    >
                      <Avatar src={a.avatarUrl} name={a.username} size="md" className="size-11" />
                      <AccountLines account={a} detail={a.ready === false ? "Finish setting up" : undefined} />
                      {switchingTo === a.id ? (
                        <IconLoader2 size={20} className="shrink-0 animate-spin text-pencil" aria-hidden="true" />
                      ) : (
                        <UnreadPill count={a.unread} />
                      )}
                    </button>
                  ))}
              </div>
            )}

            {multi &&
              (addAccount ? (
                <button type="button" className={cn(link, "min-h-14 gap-3")} onClick={addAccount}>
                  <span className="grid size-11 shrink-0 place-items-center rounded-full border border-dashed border-rule-strong">
                    <IconPlus size={18} aria-hidden="true" />
                  </span>
                  Add another account
                </button>
              ) : limitReached ? (
                <p className="px-2.5 py-2 text-ui-sm text-pencil">
                  You&apos;re signed in to {MAX_ACCOUNTS} accounts, the most for one browser. Sign out of one to add
                  another.
                </p>
              ) : null)}

            <div className="mx-1 my-1.5 h-px bg-rule" />

            <button type="button" className={link} onClick={() => go("/profile")}>
              Your profile
            </button>
            <button type="button" className={link} onClick={() => go("/settings")}>
              Settings
            </button>
            <button type="button" className={link} onClick={() => go("/support")}>
              Help
            </button>
            <button
              type="button"
              className={cn(link, "text-coral-ink")}
              onClick={() => {
                setOpen(false);
                actions.setCrisisOpen(true);
              }}
            >
              Need help now?
            </button>
            {actions.hasPin && (
              <button type="button" className={link} onClick={actions.lock} disabled={actions.busy}>
                Lock Ostracon
              </button>
            )}
            <button type="button" className={cn(link, "gap-2")} onClick={actions.signOut} disabled={actions.busy}>
              {signOutLabel(account?.username, true)}
              {switchingTo === "signing-out" && <IconLoader2 size={18} className="animate-spin" aria-hidden="true" />}
            </button>
            {multi && otherAccounts.length > 0 && (
              <p className="px-2.5 text-ui-sm text-pencil">Your other accounts stay signed in.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <AccountCrisisDialog actions={actions} />
    </>
  );
}
