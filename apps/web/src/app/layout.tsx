import "./globals.css";

import React from "react";
import type { Metadata } from "next";

import ThemeProvider from "@/components/ui/ThemeProvider";
import TopBar from "@/components/ui/top-bar";
import CommandPalette from "@/components/ui/command-palette";
import { createClient } from "@/utils/supabase/server";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RealtimeProvider } from "@/providers/realtime-provider";
import ServiceWorkerRegister from "@/components/sw-register";
import KeyboardInset from "@/components/system/keyboard-inset";
import { fontVariables } from "@/app/fonts";
import type { Account } from "@/components/account/current-account";
import { AccountsProvider } from "@/components/account/accounts-provider";
import { keptAccounts, multiAccountEnabled } from "@/lib/server/accounts";
import { UnreadCountsProvider } from "@/hooks/use-unread-counts";
import { WEB_VERSION } from "@/lib/version";

/**
 * Nothing is indexed unless a page says so: only the marketing pages do
 * (src/lib/marketing.ts, sitemap.ts, robots.ts).
 */
export const metadata: Metadata = {
  title: { default: "Ostracon", template: "%s" },
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Who am I posting as: the composer chip, reply boxes, rail and menus,
  // and the other accounts signed in on this browser (the switcher).
  let account: Account | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("username, display_name, avatar_url, is_admin, is_moderator")
      .eq("id", user.id)
      .single();
    if (profile?.username) {
      account = {
        id: user.id,
        username: profile.username,
        displayName: (profile as { display_name?: string | null }).display_name ?? null,
        avatarUrl: profile.avatar_url ?? null,
        staff: !!(profile.is_admin || profile.is_moderator),
      };
    }
  }
  const otherAccounts: Account[] = account ? await keptAccounts(account.id) : [];

  return (
    <html
      lang="en"
      className={fontVariables}
      suppressHydrationWarning
    >
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#F6F3EE" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#171513" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Ostracon" />
        <meta name="robots" content="noai, noimageai" />
        <meta name="googlebot" content="noai, noimageai" />
      </head>
      <body className="min-h-dvh bg-paper font-sans text-ink">
        <ThemeProvider>
          {/* app-frame widens to the desktop shell when the page has the
              rail (globals.css). */}
          <div className="app-frame relative mx-auto flex min-h-dvh w-full max-w-4xl flex-col">
            <RealtimeProvider userId={user?.id || null}>
              <AccountsProvider userId={user?.id ?? null} account={account} otherAccounts={otherAccounts} canAdd={multiAccountEnabled()}>
              <UnreadCountsProvider userId={account ? user!.id : null}>
              <TooltipProvider>
                <TopBar signedIn={!!user} version={WEB_VERSION} />
                {user && <CommandPalette username={account?.username} />}

                {children}
                <Toaster />
                <ServiceWorkerRegister />
                <KeyboardInset />
              </TooltipProvider>
              </UnreadCountsProvider>
              </AccountsProvider>
            </RealtimeProvider>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
