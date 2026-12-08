import Link from "next/link";
import { redirect } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import StoryForm from "@/components/story/story-form";
import { myCommunities } from "@/components/story/my-communities";

export const metadata = { title: "New story · Ostracon" };

export default async function NewStoryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, communities] = await Promise.all([
    supabase.from("profiles").select("username").eq("id", user.id).maybeSingle(),
    myCommunities(supabase as unknown as SupabaseClient, user.id),
  ]);

  return (
    <div className="pb-[70px] max-w-2xl w-full mx-auto grid gap-6">
      <header className="grid gap-2">
        <Link
          href="/post/new?mode=story"
          className="inline-flex items-center gap-1 text-xs opacity-60 hover:opacity-100"
        >
          <IconArrowLeft size={14} stroke={1.5} />
          Write
        </Link>
        <h1 className="font-serif text-3xl font-semibold">New story</h1>
        <p className="text-sm opacity-70">
          A story has chapters you post over time. Readers can follow it and pick up where
          they left off.
        </p>
      </header>
      <StoryForm communities={communities} username={profile?.username ?? "you"} />
    </div>
  );
}
