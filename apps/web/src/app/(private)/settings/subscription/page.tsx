import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getUserSubscription } from "@/utils/subscription";
import { isSupporter } from "@/lib/server/entitlements";
import { PlusPerksList } from "@/components/subscription/plus-perks-list";
import SubscriptionManager from "./subscription-manager";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";

export const metadata = {
  title: "Subscription | Ostracon",
};

export default async function SubscriptionPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth");
  }

  // Fetch available plans
  const { data: plans } = await supabase
    .from("subscription_packages")
    .select("*")
    .eq("is_active", true)
    .order("display_order", { ascending: true });

  // Get current subscription
  const [currentSubscription, supporter] = await Promise.all([getUserSubscription(user.id), isSupporter(user.id)]);

  // Check for Stripe customer ID (owner-only profile_private table)
  const { data: profile } = await supabase
    .from("profile_private")
    .select("stripe_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <SettingsPage>
      <SettingsPageHeader
        title="Ostracon+"
        description={
          currentSubscription && !currentSubscription.granted ? "Manage your subscription and billing." : undefined
        }
      />

      <SubscriptionManager
        plans={plans || []}
        currentSubscription={currentSubscription}
        hasStripeCustomer={!!profile?.stripe_customer_id}
      />

      {/* Only for supporters: nothing here sells them to anyone else. */}
      {supporter && <PlusPerksList />}
    </SettingsPage>
  );
}
