import { redirect } from "next/navigation";
import ExploreFeed from "@/components/feed/explore-feed";
import { createClient } from "@/utils/supabase/server";
import { getRequestUser } from "@/lib/server/request-user";
import { feedTabFor } from "@/lib/server/feeds";
import { isFeedTab } from "@ostracon/shared/feeds";

export const metadata = {
  title: "Home | Ostracon",
  description: "Posts from people you follow and communities you're part of, and what's new on Ostracon",
};

export default async function Explore({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  // The user once per request (shared with the layout), alongside the client.
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);
  if (!user) redirect("/auth");

  const requested = (await searchParams).tab;
  const [tab, { data: priv }] = await Promise.all([
    // ?tab= wins (links, refresh); otherwise the last tab picked, or the default.
    isFeedTab(requested) ? Promise.resolve(requested) : feedTabFor(supabase, user.id),
    supabase.from("profile_private").select("settings").eq("user_id", user.id).maybeSingle(),
  ]);
  const blur =
    (priv?.settings as { blur_sensitive_content?: boolean } | null)?.blur_sensitive_content ?? true;

  return <ExploreFeed key={tab} initialTab={tab} blur={blur} currentUserId={user.id} />;
}
