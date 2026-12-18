import { createAdminClient } from "@/utils/supabase/admin";
/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped RPCs */
import type { SupabaseClient } from "@supabase/supabase-js";
import { personName } from "@ostracon/shared/display-name";
import {
  WELCOME_SUGGESTIONS,
  type WelcomeCommunity,
  type WelcomeData,
  type WelcomePerson,
} from "@ostracon/shared/welcome";

/**
 * First run (packages/shared/src/welcome.ts, migration 023). Read as the
 * user, so row-level security and the NSFW opt-in apply (and an app session
 * never gets NSFW communities). Shared by the web's /welcome page and the
 * JSON API (GET/POST /api/welcome). Server only.
 */

/** Has this account been shown Welcome already? */
export async function wasWelcomed(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await supabase.from("profile_private").select("welcomed_at").eq("user_id", userId).maybeSingle();
  return Boolean((data as { welcomed_at?: string | null } | null)?.welcomed_at);
}

/** Record that Welcome was shown (once; later calls keep the first time). */
export async function markWelcomed(userId: string): Promise<boolean> {
  const { error } = await createAdminClient()
    .from("profile_private")
    .update({ welcomed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("welcomed_at", null);
  if (error) console.error("[welcome] mark shown:", error);
  return !error;
}

export async function loadWelcome(supabase: SupabaseClient, userId: string): Promise<WelcomeData> {
  const [me, commRes, peopleRes] = await Promise.all([
    supabase.from("profiles").select("username, display_name").eq("id", userId).maybeSingle(),
    supabase.rpc("welcome_communities", { p_limit: WELCOME_SUGGESTIONS }),
    supabase.rpc("welcome_people", { p_limit: WELCOME_SUGGESTIONS }),
  ]);
  if (commRes.error) console.error("[welcome] communities:", commRes.error);
  if (peopleRes.error) console.error("[welcome] people:", peopleRes.error);

  const commRank = ((commRes.data ?? []) as any[]).map((r) => ({ id: r.id as string, recent: Number(r.recent_posts) || 0 }));
  const peopleRank = ((peopleRes.data ?? []) as any[]).map((r) => ({ id: r.id as string, recent: Number(r.recent_posts) || 0 }));

  const [commRows, peopleRows] = await Promise.all([
    commRank.length
      ? supabase
          .from("communities")
          .select("id, name, display_name, avatar_url, member_count, join_type, is_nsfw")
          .in("id", commRank.map((c) => c.id))
      : Promise.resolve({ data: [] }),
    peopleRank.length
      ? supabase.from("profiles").select("id, username, display_name, avatar_url, bio").in("id", peopleRank.map((p) => p.id))
      : Promise.resolve({ data: [] }),
  ]);
  const commById = new Map(((commRows.data ?? []) as any[]).map((c) => [c.id as string, c]));
  const peopleById = new Map(((peopleRows.data ?? []) as any[]).map((p) => [p.id as string, p]));

  const communities: WelcomeCommunity[] = commRank.flatMap(({ id, recent }) => {
    const c = commById.get(id);
    if (!c) return [];
    return [
      {
        id,
        name: c.name,
        displayName: c.display_name,
        avatarUrl: c.avatar_url ?? null,
        memberCount: c.member_count ?? 0,
        joinType: c.join_type ?? "open",
        isNsfw: !!c.is_nsfw,
        recentPosts: recent,
      },
    ];
  });
  const people: WelcomePerson[] = peopleRank.flatMap(({ id, recent }) => {
    const p = peopleById.get(id);
    if (!p?.username) return [];
    return [
      {
        id,
        username: p.username,
        displayName: p.display_name ?? null,
        avatarUrl: p.avatar_url ?? null,
        bio: p.bio ?? null,
        recentPosts: recent,
      },
    ];
  });

  const profile = me.data as { username?: string | null; display_name?: string | null } | null;
  return {
    name: profile?.username ? personName(profile.display_name, profile.username) : "",
    communities,
    people,
  };
}

