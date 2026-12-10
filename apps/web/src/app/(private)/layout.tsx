import React from "react";

import AppNav from "@/components/ui/app-nav";
import SideColumn from "@/components/ui/side-column";
import { cn } from "@/lib/utils";
import AgeWarningBanner from "@/components/age-warning-banner";
import ModerationWarningBanner from "@/components/moderation-warning-banner";
import { createClient } from "@/utils/supabase/server";
import { getRequestUser } from "@/lib/server/request-user";
import { isCurrentlyRestricted } from "@ostracon/shared/account-access";
import RestrictedAccountBar from "@/components/restricted-account-bar";
import { WEB_VERSION } from "@/lib/version";

export default async function PrivateLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);

  // Side by side (F.20): the account's status, an open age warning, and the
  // latest warning they haven't acknowledged (the rule and the note).
  const [{ data: profile }, { data: ageWarning }, { data: warning }] = await Promise.all([
    supabase.from("profiles").select("account_status, suspended_until").eq("id", user!.id).single(),
    supabase
      .from("age_verification_warnings")
      .select("reason, issued_at")
      .eq("user_id", user!.id)
      .is("resolved_at", null)
      .maybeSingle(),
    supabase
      .from("user_warnings")
      .select("id, reason, rule, note, created_at, communities:community_id (display_name, name)")
      .eq("user_id", user!.id)
      .is("acknowledged_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const restricted = isCurrentlyRestricted(
    profile?.account_status,
    profile?.suspended_until ?? null,
  );
  const warningCommunity = (
    Array.isArray(warning?.communities) ? warning?.communities[0] : warning?.communities
  ) as { display_name?: string | null; name?: string | null } | null | undefined;

  const shell = !!user && !restricted;

  // Phone: TopBar, the page, the fixed BottomNav. Desktop (Desktop.dc.html):
  // the rail (from 1024px), the page column, and the side column from 1280px.
  return (
    <div
      data-shell={shell ? "" : undefined}
      className={cn(
        "flex flex-grow flex-col bg-paper",
        shell &&
          "lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-8 lg:pr-6 xl:grid-cols-[260px_minmax(0,640px)_300px] xl:justify-center xl:pr-0",
      )}
    >
      {shell && <AppNav version={WEB_VERSION} />}
      <div className="flex min-h-full min-w-0 flex-grow flex-col">
      {ageWarning && (
        <AgeWarningBanner
          reason={ageWarning.reason}
          issuedAt={ageWarning.issued_at}
        />
      )}
      {warning && (
        <ModerationWarningBanner
          id={warning.id}
          rule={warning.rule ?? warning.reason}
          communityName={warningCommunity?.display_name || warningCommunity?.name || null}
          note={warning.note ?? null}
          issuedAt={warning.created_at}
        />
      )}
      {/* Suspended and banned users only reach /appeal (src/proxy.ts): no
          app navigation, just appeals, support and sign out. */}
      {restricted && <RestrictedAccountBar />}
      {/* pb clears the fixed bottom nav (76px plus the safe area); on
          desktop the rail replaces it. */}
      <main
        className={cn(
          "flex flex-grow flex-col px-gutter pt-2 md:px-6",
          shell ? "pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:px-0 lg:pb-12 lg:pt-6" : "pb-8",
        )}
      >
        {children}
      </main>
      </div>

      {shell && (
        <div data-side-column className="hidden xl:block">
          <SideColumn userId={user!.id} />
        </div>
      )}
    </div>
  );
}
