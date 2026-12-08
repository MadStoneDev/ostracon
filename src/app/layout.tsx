import "./globals.css";

import React from "react";

import ThemeProvider from "@/components/ui/ThemeProvider";
import TopBar from "@/components/ui/top-bar";
import CommandPalette from "@/components/ui/command-palette";
import { createClient } from "@/utils/supabase/server";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RealtimeProvider } from "@/providers/realtime-provider";
import ServiceWorkerRegister from "@/components/sw-register";
import { fontVariables } from "@/app/fonts";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let username: string | undefined;
  let avatarUrl: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("username, avatar_url")
      .eq("id", user.id)
      .single();
    username = profile?.username;
    avatarUrl = profile?.avatar_url ?? null;
  }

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
          <div className="relative mx-auto flex min-h-dvh w-full max-w-4xl flex-col">
            <RealtimeProvider userId={user?.id || null}>
              <TooltipProvider>
                <TopBar signedIn={!!user} username={username} avatarUrl={avatarUrl} />
                {user && <CommandPalette username={username} />}

                {children}
                <Toaster />
                <ServiceWorkerRegister />
              </TooltipProvider>
            </RealtimeProvider>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
