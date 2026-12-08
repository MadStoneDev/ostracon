import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import PeopleSettings, { type ListedPerson } from "@/components/settings/people-settings";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";

export const metadata = { title: "Blocked & muted people | Ostracon" };

export default async function PeopleSettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: blocks }, { data: mutes }] = await Promise.all([
    supabase.from("blocked_users").select("blocked_id").eq("blocker_id", user.id),
    supabase.from("muted_users").select("muted_id").eq("muter_id", user.id),
  ]);
  const blockedIds = (blocks ?? []).map((b) => b.blocked_id as string);
  const mutedIds = (mutes ?? []).map((m) => m.muted_id as string);
  const ids = [...new Set([...blockedIds, ...mutedIds])];
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids)
    : { data: [] };

  const byId = new Map(
    (profiles ?? []).map((p) => [
      p.id,
      { id: p.id, username: p.username, displayName: (p.display_name as string | null) ?? null, avatarUrl: p.avatar_url },
    ]),
  );
  const pick = (list: string[]) => list.map((id) => byId.get(id)).filter((p): p is ListedPerson => !!p);

  return (
    <SettingsPage>
      <SettingsPageHeader title="Blocked & muted people" />
      <PeopleSettings blocked={pick(blockedIds)} muted={pick(mutedIds)} />
    </SettingsPage>
  );
}
