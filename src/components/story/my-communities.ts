import type { SupabaseClient } from "@supabase/supabase-js";

/** Communities the user belongs to (for the story form). Server only. */
export async function myCommunities(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ id: string; name: string; display_name: string | null }[]> {
  const { data: memberships } = await supabase
    .from("community_members")
    .select("community_id")
    .eq("user_id", userId);
  const ids = (memberships ?? []).map((m) => m.community_id as string);
  if (ids.length === 0) return [];
  const { data } = await supabase
    .from("communities")
    .select("id, name, display_name")
    .in("id", ids)
    .order("name");
  return (data ?? []) as { id: string; name: string; display_name: string | null }[];
}
