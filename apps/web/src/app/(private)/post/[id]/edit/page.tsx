import React from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

import PostForm from "@/components/feed/post/post-form";
import { isArchived } from "@ostracon/shared/post-rules";
import { isSupporter } from "@/lib/server/entitlements";
import type { Database } from "../../../../../../database.types";

type Tag = Database["public"]["Tables"]["tags"]["Row"];

interface PageProps {
  params: Promise<{ id: string }>;
}

async function getPostById(postId: string) {
  const supabase = await createClient();

  // First check if the current user is the owner of this post
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data: post, error } = await supabase
    .from("fragments")
    .select(
      `
      *,
      profiles:user_id (
        id,
        username,
        avatar_url
      ),
      communities:community_id (
        id,
        name,
        display_name
      )
    `,
    )
    .eq("id", postId)
    .single();

  if (error) {
    console.error("Error fetching post:", error);
    return null;
  }

  // Check if the current user is the owner of this post (an anonymous
  // post's author is in fragment_authors, which only they can read).
  if (post.user_id !== user.id) {
    const { data: mine } = await supabase
      .from("fragment_authors")
      .select("fragment_id")
      .eq("fragment_id", postId)
      .maybeSingle();
    if (!mine) redirect(`/post/${postId}`); // Redirect to view page if not the owner
  }

  // Its community was deleted: it can't be changed any more (G.2).
  if (isArchived(post.visibility)) redirect(`/post/${postId}`);

  return post;
}

async function fetchUser() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth");
  } else {
    return user;
  }
}

export default async function EditPostPage({ params }: PageProps) {
  const resolvedParams = await params;
  const currentUser = await fetchUser();

  const postId = resolvedParams.id;
  const post = await getPostById(postId);

  if (!post) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-4">
        <span className="text-lg font-bold mb-2">Post not found</span>
        <span className="text-sm italic text-center">
          The post you&apos;re looking for doesn&apos;t exist or has been removed.
        </span>
      </div>
    );
  }

  // Its tags, to change while editing (F.21; PATCH replaces them).
  const supabase = await createClient();
  const [{ data: tagRows }, canSchedule] = await Promise.all([
    supabase.from("fragments_tags").select("tags:tag_id (*)").eq("fragment_id", postId),
    isSupporter(currentUser.id),
  ]);
  const initialTags = ((tagRows ?? []) as { tags: Tag | Tag[] | null }[]).flatMap((r) =>
    Array.isArray(r.tags) ? r.tags : r.tags ? [r.tags] : [],
  );

  return (
    <PostForm
      currentUser={currentUser}
      postId={postId}
      post={post}
      isEditing={true}
      canSchedule={canSchedule}
      initialTags={initialTags}
    />
  );
}
