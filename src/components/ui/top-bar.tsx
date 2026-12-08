"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  IconHeartHandshake,
  IconInfoCircle,
  IconLifebuoy,
  IconLock,
  IconLogout,
  IconSearch,
  IconSettings,
  IconUser,
  IconX,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { Logo } from "@/components/ui/logo";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { CrisisDialog } from "@/components/crisis/need-help-now";

/** Shared look for the bar's round 44px icon buttons. */
const iconButton =
  "press grid size-11 place-items-center rounded-full text-ink hover:bg-sand";

/**
 * The top bar: the logo on the left; search and the account menu on the
 * right (DESIGN.md "Layout": search sits in the top bar). The account menu
 * holds what used to be the slide-out menu: profile, settings, help, the
 * crisis lines, locking (if a PIN is set) and signing out.
 */
export default function TopBar({
  signedIn,
  username,
  avatarUrl,
}: {
  signedIn: boolean;
  username?: string | null;
  avatarUrl?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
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

  const openSearch = () => {
    // The command palette listens for Cmd/Ctrl+K.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
  };

  const writing = pathname === "/post/new";

  return (
    <header className="sticky top-0 z-40 bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/80">
      <div className="mx-auto flex h-16 w-full items-center justify-between gap-4 px-gutter md:px-6">
        <Link href="/" className="press -ml-1 flex min-h-tap items-center rounded-pill px-1" aria-label="Ostracon home">
          <Logo />
        </Link>

        <div className="flex items-center gap-1">
          {signedIn ? (
            <>
              {writing ? (
                <button type="button" className={iconButton} onClick={() => router.back()} aria-label="Close">
                  <IconX size={22} aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className={iconButton} onClick={openSearch} aria-label="Search (Ctrl+K)">
                  <IconSearch size={22} aria-hidden="true" />
                </button>
              )}

              <Menu>
                <MenuTrigger
                  className={cn(iconButton, "data-[state=open]:bg-sand")}
                  aria-label="Account menu"
                  disabled={busy}
                >
                  <Avatar src={avatarUrl} name={username || "You"} size="sm" />
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem icon={<IconUser />} onSelect={() => router.push("/profile")}>
                    {username ? `@${username}` : "Profile"}
                  </MenuItem>
                  <MenuItem icon={<IconSettings />} onSelect={() => router.push("/settings")}>
                    Settings
                  </MenuItem>
                  <MenuItem icon={<IconLifebuoy />} onSelect={() => router.push("/support")}>
                    Help
                  </MenuItem>
                  <MenuItem icon={<IconHeartHandshake />} onSelect={() => setCrisisOpen(true)}>
                    Need help now?
                  </MenuItem>
                  <MenuSeparator />
                  {hasPin && (
                    <MenuItem icon={<IconLock />} onSelect={lock}>
                      Lock Ostracon
                    </MenuItem>
                  )}
                  <MenuItem icon={<IconLogout />} onSelect={signOut}>
                    Sign out
                  </MenuItem>
                </MenuContent>
              </Menu>
              <CrisisDialog open={crisisOpen} onOpenChange={setCrisisOpen} />
            </>
          ) : (
            <Link href="/info" className={iconButton} aria-label="About Ostracon">
              <IconInfoCircle size={22} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
