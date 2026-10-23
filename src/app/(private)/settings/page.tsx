import { Metadata } from "next";
import { redirect } from "next/navigation";
import AccountSettings from "@/components/profile/account-settings";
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
    .select("username")
    .eq("id", user.id)
    .single();

  return <AccountSettings username={profile?.username} />;
}
