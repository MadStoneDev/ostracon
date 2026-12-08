import { Metadata } from "next";
import { redirect } from "next/navigation";
import AccountSettings from "@/components/profile/account-settings";
import NeedHelpNow from "@/components/crisis/need-help-now";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = {
  title: "Settings | Ostracon",
  description: "Manage your account settings",
};

export default async function Settings() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, display_name, is_admin, is_moderator")
    .eq("id", user.id)
    .single();

  return (
    <>
      <AccountSettings
        username={profile?.username}
        displayName={(profile?.display_name as string | null) ?? null}
        isStaff={!!(profile?.is_admin || profile?.is_moderator)}
      />
      <section className="mt-8 mb-4">
        <h2 className="text-lg font-bold mb-2">Support</h2>
        <p className="text-sm opacity-70 mb-3">
          Struggling, or worried about someone? Free, confidential crisis
          lines are open any time.
        </p>
        <NeedHelpNow className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 transition-colors" />
      </section>
    </>
  );
}
