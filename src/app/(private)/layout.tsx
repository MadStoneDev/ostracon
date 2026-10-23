import React from "react";
import { redirect } from "next/navigation";

import BottomNav from "@/components/ui/bottom-nav";
import AgeWarningBanner from "@/components/age-warning-banner";
import { createClient } from "@/utils/supabase/server";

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

  const { data: ageWarning } = await supabase
    .from("age_verification_warnings")
    .select("reason, issued_at")
    .eq("user_id", user!.id)
    .is("resolved_at", null)
    .maybeSingle();

  return (
    <div
      className={`flex-grow flex flex-col bg-white dark:bg-dark overflow-y-auto`}
    >
      {ageWarning && (
        <AgeWarningBanner
          reason={ageWarning.reason}
          issuedAt={ageWarning.issued_at}
        />
      )}
      <main className={`flex-grow flex flex-col p-6`}>{children}</main>

      {user ? <BottomNav user={user} profile={profile} /> : null}
    </div>
  );
}
