import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Avatar } from "@/components/ui/avatar";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";

export const metadata = { title: "Signed-in accounts | Ostracon" };

/** Signed-in accounts: a placeholder until multiple accounts arrive (E.5). */
export default async function AccountsSettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");
  const { data: profile } = await supabase.from("profiles").select("username, avatar_url").eq("id", user.id).single();

  return (
    <SettingsPage>
      <SettingsPageHeader
        title="Signed-in accounts"
        description="Soon you'll be able to stay signed in to up to five accounts and switch between them from your avatar."
      />
      <div className="flex items-center gap-3 rounded-card border border-rule bg-sheet px-4 py-3">
        <Avatar src={profile?.avatar_url} name={profile?.username ?? "You"} size="md" />
        <span className="flex flex-col">
          <span className="text-ui-lg font-medium">@{profile?.username}</span>
          <span className="text-ui-xs text-pencil">This device · current account</span>
        </span>
      </div>
    </SettingsPage>
  );
}
