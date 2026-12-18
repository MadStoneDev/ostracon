import { Metadata } from "next";
import { redirect } from "next/navigation";
import SettingsHome from "@/components/settings/settings-home";
import { createClient } from "@/utils/supabase/server";
import { getUserSubscription } from "@/utils/subscription";
import { isPinEnabled } from "@/utils/redis/pin-lock";
import { WEB_VERSION } from "@/lib/version";
import { PLUS_ON_SALE, PLUS_PRICE_LABEL } from "@/lib/plus";
import { hasPerk } from "@/lib/server/entitlements";

export const metadata: Metadata = {
  title: "Settings | Ostracon",
  description: "Manage your account settings",
};


export default async function Settings() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, blocked, muted, mutedWords, factors, subscription, stats] = await Promise.all([
    supabase.from("profiles").select("username, display_name").eq("id", user.id).single(),
    supabase.from("blocked_users").select("blocked_id", { count: "exact", head: true }).eq("blocker_id", user.id),
    supabase.from("muted_users").select("muted_id", { count: "exact", head: true }).eq("muter_id", user.id),
    // Active muted words: forever, or not expired yet.
    supabase
      .from("muted_words")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`),
    supabase.auth.mfa.listFactors(),
    getUserSubscription(user.id),
    hasPerk(user.id, "stats"),
  ]);

  const twoFactor = !!factors.data?.totp?.some((f) => f.status === "verified");

  return (
    <SettingsHome
      username={profile?.username ?? ""}
      displayName={(profile?.display_name as string | null) ?? null}
      counts={{ people: (blocked.count ?? 0) + (muted.count ?? 0), mutedWords: mutedWords.error ? null : (mutedWords.count ?? 0) }}
      security={{ twoFactor, pin: isPinEnabled(user) }}
      plus={{ active: subscription?.status === "active", stats, priceLabel: PLUS_ON_SALE ? PLUS_PRICE_LABEL : null }}
      version={WEB_VERSION}
    />
  );
}
