import { Metadata } from "next";
import { redirect } from "next/navigation";
import SettingsHome from "@/components/settings/settings-home";
import { createClient } from "@/utils/supabase/server";
import { getUserSubscription } from "@/utils/subscription";
import { isPinEnabled } from "@/utils/redis/pin-lock";

export const metadata: Metadata = {
  title: "Settings | Ostracon",
  description: "Manage your account settings",
};

/** Ostracon+ price (DESIGN.md). */
const PLUS_PRICE_LABEL = "A$2.49/month";

export default async function Settings() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, blocked, muted, factors, subscription] = await Promise.all([
    supabase.from("profiles").select("username, display_name").eq("id", user.id).single(),
    supabase.from("blocked_users").select("blocked_id", { count: "exact", head: true }).eq("blocker_id", user.id),
    supabase.from("muted_users").select("muted_id", { count: "exact", head: true }).eq("muter_id", user.id),
    supabase.auth.mfa.listFactors(),
    getUserSubscription(user.id),
  ]);

  const twoFactor = !!factors.data?.totp?.some((f) => f.status === "verified");

  return (
    <SettingsHome
      username={profile?.username ?? ""}
      displayName={(profile?.display_name as string | null) ?? null}
      counts={{ people: (blocked.count ?? 0) + (muted.count ?? 0) }}
      security={{ twoFactor, pin: isPinEnabled(user) }}
      plus={{ active: subscription?.status === "active", priceLabel: PLUS_PRICE_LABEL }}
    />
  );
}
