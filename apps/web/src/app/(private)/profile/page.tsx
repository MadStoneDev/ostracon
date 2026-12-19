import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

/** Your own profile, on the tab asked for (/profile?tab=drafts). */
export default async function ProfileRedirect({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const currentUser = user ? user.id : null;

  // Get username from Supabase public.users table
  if (!currentUser) {
    return <div>No user found</div>;
  }

  const checkUser = await supabase
    .from("profiles")
    .select("username")
    .eq("id", currentUser)
    .single();

  if (!checkUser) {
    return <div>No user found</div>;
  }

  const username = checkUser.data!.username;

  redirect(`/profile/${username}${typeof tab === "string" ? `?tab=${encodeURIComponent(tab)}` : ""}`);
}
