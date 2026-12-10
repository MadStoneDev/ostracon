import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { getStoryView } from "@/lib/server/stories";
import StoryForm from "@/components/story/story-form";
import ChapterManager from "@/components/story/chapter-manager";
import { myCommunities } from "@/components/story/my-communities";

export const metadata = { title: "Edit story · Ostracon" };

export default async function EditStoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const client = supabase as unknown as SupabaseClient;
  const view = await getStoryView(client, user.id, id);
  if (!view || !view.isOwner) notFound();
  const communities = await myCommunities(client, user.id);
  // Keep a community the author has since left selectable (it stays until changed).
  if (view.community && !communities.some((c) => c.id === view.community!.id)) {
    communities.unshift(view.community);
  }
  const s = view.story;

  return (
    <div className="pb-[70px] max-w-2xl w-full mx-auto grid gap-8">
      <header className="grid gap-2">
        <Link
          href={`/story/${id}`}
          className="inline-flex items-center gap-1 text-xs opacity-60 hover:opacity-100"
        >
          <IconArrowLeft size={14} stroke={1.5} />
          Contents
        </Link>
        <h1 className="font-serif text-3xl font-semibold">Edit story</h1>
      </header>
      <StoryForm
        username={view.author?.username ?? "you"}
        communities={communities}
        initial={{
          id: s.id,
          title: s.title,
          blurb: s.blurb,
          coverUrl: s.cover_url,
          coverAlt: s.cover_alt ?? null,
          status: s.status,
          isNsfw: s.is_nsfw,
          contentWarning: s.content_warning,
          communityId: s.community_id,
        }}
      />
      <ChapterManager storyId={s.id} storyTitle={s.title} initialChapters={view.chapters} />
    </div>
  );
}
