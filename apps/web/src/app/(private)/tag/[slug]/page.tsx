import { redirect } from "next/navigation";
import { IconHash } from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/server";
import { getRequestUser } from "@/lib/server/request-user";
import { loadTagPage } from "@/lib/server/tags";
import EmptyState from "@/components/ui/empty-state";
import TagPosts from "@/components/tag/tag-posts";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: `#${slug} | Ostracon` };
}

/**
 * Posts with a tag, newest first (the app's tag screen,
 * apps/mobile/src/app/(app)/tag/[slug].tsx). The TopBar says "#slug" on
 * phones (src/lib/shell.ts).
 */
export default async function TagPage({ params }: PageProps) {
  const { slug } = await params;
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);
  if (!user) redirect("/auth");

  const [{ tag, posts }, { data: priv }] = await Promise.all([
    loadTagPage(supabase, user.id, slug),
    supabase.from("profile_private").select("settings").eq("user_id", user.id).maybeSingle(),
  ]);
  const blur =
    (priv?.settings as { blur_sensitive_content?: boolean } | null)?.blur_sensitive_content ?? true;

  return (
    <div className="mx-auto flex w-full max-w-column flex-col gap-3">
      <h1 className="hidden pt-2 font-reading text-h1 font-semibold lg:block">#{tag?.tag ?? slug}</h1>
      {posts.length === 0 ? (
        <EmptyState icon={<IconHash size={40} stroke={1.5} />} title="No posts with this tag" />
      ) : (
        <TagPosts initialPosts={posts} blur={blur} />
      )}
    </div>
  );
}
