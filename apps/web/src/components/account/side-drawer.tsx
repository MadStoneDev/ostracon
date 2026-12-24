"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { IconLoader2, IconLock, IconPlus } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { useCurrentAccount } from "@/components/account/current-account";
import { AccountCrisisDialog, UnreadPill, useAccountActions } from "@/components/account/account-menu";
import { signOutLabel } from "@/lib/accounts/switching";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { personName } from "@ostracon/shared/display-name";

const row =
  "press flex min-h-12 w-full items-center gap-3 rounded-field px-2 text-left text-ui-lg text-ink hover:bg-sand disabled:pointer-events-none disabled:opacity-50";

/** How far a swipe left has to go (px) before letting go closes the drawer. */
const SWIPE_CLOSE = 72;

/**
 * The side drawer (DESIGN.md Layout, Drawer.dc.html), opened by the logo in
 * the phone TopBar: your avatar, name and @handle; your other signed-in
 * accounts with unread counts (tap to switch); Add another account; a line;
 * Your profile, Settings, Help, Lock Ostracon (with a PIN), the Night
 * switch, Admin (staff) (no Ostracon+ until Phase G, F.31); at the bottom
 * Need help now?, Sign out of
 * @handle and the version. Closes with a tap outside, Escape, the browser's
 * back button (opening it adds a history entry) and a swipe left.
 */
export function SideDrawer({
  open,
  onOpenChange,
  version,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Ostracon <version> · <commit>" (src/lib/version.ts, passed down from the server). */
  version: string;
}) {
  const router = useRouter();
  const ctx = useCurrentAccount();
  const { account, otherAccounts, switchAccount, addAccount, limitReached, switchingTo, refreshUnread } = ctx;
  const actions = useAccountActions(!!account);
  const { resolvedTheme, setTheme } = useTheme();
  const night = resolvedTheme === "dark";
  const multi = !!switchAccount;

  // Back closes it: opening pushes an entry (keeping Next's own state);
  // going back pops it. Closing another way takes the entry off again.
  const pushed = React.useRef(false);
  React.useEffect(() => {
    if (!open) return;
    refreshUnread?.();
    window.history.pushState({ ...(window.history.state ?? {}), ostraconDrawer: true }, "");
    pushed.current = true;
    const onPop = () => {
      // Still on a drawer entry (a doubled effect in development): stay open.
      if ((window.history.state as { ostraconDrawer?: boolean } | null)?.ostraconDrawer) return;
      pushed.current = false;
      onOpenChange(false);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (pushed.current) {
        pushed.current = false;
        window.history.back();
      }
    };
  }, [open, onOpenChange, refreshUnread]);

  /** Leave for a page: the drawer's history entry becomes that page. */
  const go = (path: string) => {
    pushed.current = false;
    onOpenChange(false);
    router.replace(path);
  };

  // Swipe left to close: the panel follows the finger.
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const [dragX, setDragX] = React.useState(0);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!start.current) return;
    const t = e.touches[0];
    const dx = t.clientX - start.current.x;
    const dy = t.clientY - start.current.y;
    if (dx < -10 && -dx > Math.abs(dy) * 1.5) setDragX(dx);
    else if (dragX !== 0 && dx >= 0) setDragX(0);
  };
  const onTouchEnd = () => {
    const closes = dragX <= -SWIPE_CLOSE;
    start.current = null;
    setDragX(0);
    if (closes) onOpenChange(false);
  };

  return (
    <>
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/35 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={onTouchEnd}
            style={dragX ? { transform: `translateX(${dragX}px)`, transition: "none" } : undefined}
            className={cn(
              "fixed inset-y-0 left-0 z-50 flex w-[min(304px,84vw)] flex-col overflow-y-auto rounded-r-[22px] bg-sheet px-3 text-ink shadow-pop focus:outline-none",
              "pb-[max(1.125rem,env(safe-area-inset-bottom))] pt-[max(1.125rem,env(safe-area-inset-top))]",
              "data-[state=open]:animate-drawer-in data-[state=closed]:animate-drawer-out",
            )}
          >
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            {account && (
              <div className="flex items-center gap-3 px-2 pb-3 pt-1">
                <Avatar src={account.avatarUrl} name={account.username} size="lg" className="size-[52px]" />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-[1rem] font-semibold">
                    {personName(account.displayName, account.username)}
                  </span>
                  <span className="truncate text-ui text-pencil">@{account.username}</span>
                </span>
              </div>
            )}

            {multi &&
              otherAccounts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={cn(row, "min-h-[52px]")}
                  disabled={!!switchingTo}
                  onClick={() => switchAccount?.(a.id)}
                  aria-label={`Switch to @${a.username}${a.unread ? `, ${a.unread} unread` : ""}`}
                >
                  <Avatar src={a.avatarUrl} name={a.username} size="sm" className="size-[34px]" />
                  <span className="min-w-0 flex-1 truncate">@{a.username}</span>
                  {switchingTo === a.id ? (
                    <IconLoader2 size={18} className="shrink-0 animate-spin text-pencil" aria-hidden="true" />
                  ) : (
                    <UnreadPill count={a.unread} />
                  )}
                </button>
              ))}
            {multi &&
              (addAccount ? (
                <button type="button" className={cn(row, "min-h-[52px]")} onClick={addAccount}>
                  <span className="grid size-[34px] shrink-0 place-items-center rounded-full border border-dashed border-rule-strong text-pencil">
                    <IconPlus size={18} aria-hidden="true" />
                  </span>
                  Add another account
                </button>
              ) : limitReached ? (
                <p className="px-2 py-2 text-ui-sm text-pencil">
                  You&apos;re signed in to {MAX_ACCOUNTS} accounts, the most for one browser.
                </p>
              ) : null)}

            <div className="mx-2 my-2 h-px bg-rule" />

            <button type="button" className={row} onClick={() => go("/profile")}>
              Your profile
            </button>
            <button type="button" className={row} onClick={() => go("/profile/saved")}>
              Saved
            </button>
            {/* Drafts left the profile's tabs (F.39). */}
            <button type="button" className={row} onClick={() => go("/profile/drafts")}>
              Drafts
            </button>
            <button type="button" className={row} onClick={() => go("/settings")}>
              Settings
            </button>
            <button type="button" className={row} onClick={() => go("/support")}>
              Help
            </button>
            {actions.hasPin && (
              <button type="button" className={row} onClick={actions.lock} disabled={actions.busy}>
                <IconLock size={20} aria-hidden="true" />
                Lock Ostracon
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={night}
              className={cn(row, "justify-between")}
              onClick={() => setTheme(night ? "light" : "dark")}
            >
              Night
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-[26px] w-11 shrink-0 rounded-pill p-[3px] transition-colors duration-180 ease-out",
                  night ? "justify-end bg-coral" : "justify-start bg-rule",
                )}
              >
                <span className="size-5 rounded-full bg-sheet shadow-sm" />
              </span>
            </button>
            {account?.staff && (
              <button type="button" className={cn(row, "text-pencil")} onClick={() => go("/admin")}>
                Admin
              </button>
            )}

            <div className="min-h-4 flex-1" />

            <button
              type="button"
              className={cn(row, "font-medium text-coral-ink")}
              onClick={() => {
                onOpenChange(false);
                actions.setCrisisOpen(true);
              }}
            >
              Need help now?
            </button>
            <button type="button" className={cn(row, "gap-2")} onClick={actions.signOut} disabled={actions.busy}>
              {signOutLabel(account?.username, true)}
              {switchingTo === "signing-out" && <IconLoader2 size={18} className="animate-spin" aria-hidden="true" />}
            </button>
            <span className="px-2 pt-2.5 text-ui-xs text-pencil">{version}</span>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      <AccountCrisisDialog actions={actions} />
    </>
  );
}
