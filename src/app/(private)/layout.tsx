import React from "react";

import BottomNav from "@/components/ui/bottom-nav";
import AgeWarningBanner from "@/components/age-warning-banner";
import ModerationWarningBanner from "@/components/moderation-warning-banner";
import { createClient } from "@/utils/supabase/server";
import { isCurrentlyRestricted } from "@/lib/account-access";
import RestrictedAccountBar from "@/components/restricted-account-bar";

export default async function PrivateLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user!.id)
    .single();

  const restricted = isCurrentlyRestricted(
    profile?.account_status,
    profile?.suspended_until ?? null,
  );

  const { data: ageWarning } = await supabase
    .from("age_verification_warnings")
    .select("reason, issued_at")
    .eq("user_id", user!.id)
    .is("resolved_at", null)
    .maybeSingle();

  // The latest warning they haven't acknowledged: the rule and the note.
  const { data: warning } = await supabase
    .from("user_warnings")
    .select("id, reason, rule, note, created_at, communities:community_id (display_name, name)")
    .eq("user_id", user!.id)
    .is("acknowledged_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const warningCommunity = (
    Array.isArray(warning?.communities) ? warning?.communities[0] : warning?.communities
  ) as { display_name?: string | null; name?: string | null } | null | undefined;

  return (
    <div className="flex flex-grow flex-col bg-paper">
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
      {/* pb clears the fixed bottom nav (76px plus the safe area). */}
      <main
        className={`flex flex-grow flex-col px-gutter pt-2 md:px-6 ${
          user && !restricted ? "pb-[calc(6.5rem+env(safe-area-inset-bottom))]" : "pb-8"
        }`}
      >
        {children}
      </main>

      {user && !restricted ? (
        <BottomNav user={user} />
      ) : null}
    </div>
  );
}
