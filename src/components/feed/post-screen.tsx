"use client";

import BottomNav from "@/components/ui/bottom-nav";
import Post from "@/components/feed/single-post";
import PostComments from "@/components/feed/post-comments";

import type { User } from "@supabase/supabase-js";
import type { Database } from "../../../database.types";
import type { UserSettings } from "@/types/settings.types";
import type { ReactionSummary } from "@/lib/reactions";

type FragmentRow = Database["public"]["Tables"]["fragments"]["Row"];
type CommunityRow = Database["public"]["Tables"]["communities"]["Row"];
type EnhancedFragment = FragmentRow & {
  profiles?: {
    username: string;
    avatar_url?: string;
    id?: string;
  } | null;
  communities?: Pick<CommunityRow, "name" | "id"> | null;
  reactions: ReactionSummary;
  commentCount: number;
  userCommented: boolean;
};

type PostComment = {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  fragment_id: string;
  is_edited: boolean;
  reaction_count: number;
  user_has_liked: boolean;
  is_own?: boolean;
  anonymous_label?: string | null;
  users: { username: string; avatar_url: string };
};

export default function PostScreen({
  postId,
  post,
  settings,
  authenticated,
  comments,
  currentUser,
  viewerIsAnonymousAuthor = false,
}: {
  postId: string;
  post: EnhancedFragment;
  settings: { settings?: Partial<UserSettings> } | UserSettings | null;
  authenticated: boolean;
  comments: PostComment[];
  currentUser: User | null;
  /** The viewer wrote this anonymous post. */
  viewerIsAnonymousAuthor?: boolean;
}) {
  // Determine if we should blur content based on settings.
  // Supports both shapes: raw UserSettings or { settings: Partial<UserSettings> }.
  const blurSetting = settings
    ? "blur_sensitive_content" in settings
      ? settings.blur_sensitive_content
      : settings.settings?.blur_sensitive_content
    : undefined;
  const shouldBlur = blurSetting ?? true;

  return (
    <>
      <div className="post-content">
        <Post
          postId={postId}
          avatar_url={post.profiles?.avatar_url || ""}
          username={post.profiles?.username || ""}
          title={post.title || ""}
          content={post.content || ""}
          nsfw={post.is_nsfw || false}
          commentsAllowed={post.comments_open ?? true}
          reactionsAllowed={post.reactions_open ?? true}
          blur={shouldBlur}
          timestamp={post.published_at || ""}
          groupId={post.community_id}
          groupName={post.communities?.name || ""}
          truncate={false}
          isExpanded={true}
          authorId={post.user_id || ""}

          contentWarning={(post as { content_warning?: string | null }).content_warning ?? null}
          // Pass interaction data from enhanced post
          initialReactions={post.reactions}
          postType={(post as { post_type?: string | null }).post_type ?? null}
          initialCommentCount={post.commentCount || comments?.length || 0}
          initialUserCommented={post.userCommented}
        />
      </div>

      {/* Comments: always listed; when comments are off nobody can add new
          ones (the server refuses too), but existing ones stay visible. */}
      <div className={`comments-container`}>
        <div className="h-[1px] bg-dark/20 dark:bg-light/20 mt-2 mb-4"></div>
        <PostComments
          postId={postId}
          initialComments={comments}
          currentUser={currentUser}
          commentsOpen={post.comments_open !== false}
          viewerIsAnonymousAuthor={viewerIsAnonymousAuthor}
        />
      </div>

      {authenticated && <BottomNav />}
    </>
  );
}
