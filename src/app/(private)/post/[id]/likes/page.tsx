import React from "react";
import SingleUser from "@/components/feed/single-user";
import { createClient } from "@/utils/supabase/server";
import Link from "next/link";
import { IconArrowLeft } from "@tabler/icons-react";
import { REACTION_SETS, reactionByKey, reactionSetFor } from "@/lib/reactions";
import { ReactionIcon } from "@/components/feed/post/reaction-icon";

// Define interface for the params
interface PageParams {
  id: string;
}

/** Who reacted, and with what: only the post's current reaction set. */
async function getReactions(postId: string) {
  const supabase = await createClient();

  const { data: post } = await supabase
    .from("fragments")
    .select("post_type, is_nsfw")
    .eq("id", postId)
    .maybeSingle();
  if (!post) return null;
  const set = reactionSetFor({ postType: post.post_type, isNsfw: post.is_nsfw });

  const { data, error } = await supabase
    .from("fragment_reactions")
    .select("user_id, reaction_key")
    .eq("fragment_id", postId)
    .eq("reaction_set", set)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching reactions:", error);
    return { set, reactions: [] };
  }

  return {
    set,
    reactions: (data || []) as { user_id: string; reaction_key: string }[],
  };
}

export default async function Page({
  params,
}: {
  params: Promise<PageParams>;
}) {
  const postId = (await params).id;
  const result = await getReactions(postId);
  const reactions = result?.reactions ?? [];

  return (
    <div className={`grid z-0`}>
      <section className={`pb-4 border-b`}>
        <h1 className={`text-xl font-bold`}>Reactions</h1>
        <Link
          href={`/post/${postId}`}
          className={`mt-2 flex items-center gap-1 text-neutral-500 hover:text-primary text-sm transition-all duration-300 ease-in-out`}
        >
          <IconArrowLeft size={18} strokeWidth={1.5} /> Back to Post
        </Link>
        {result && reactions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            {REACTION_SETS[result.set].reactions.map((r) => {
              const n = reactions.filter((x) => x.reaction_key === r.key).length;
              return (
                <span key={r.key} className="flex items-center gap-1 opacity-70">
                  <ReactionIcon icon={r.icon} size={16} /> {r.label} {n}
                </span>
              );
            })}
          </div>
        )}
      </section>

      <section className={`pb-[70px] transition-all duration-300 ease-in-out`}>
        {reactions.length === 0 ? (
          <div className="py-8 text-center text-gray-500">No reactions yet</div>
        ) : (
          reactions.map((reaction) => {
            const def = reactionByKey(reaction.reaction_key);
            return (
              <div
                key={`reaction-${reaction.user_id}`}
                className={`py-4 flex items-center gap-3 border-b border-dark/5 dark:border-light/5`}
              >
                <div className="flex-grow min-w-0">
                  <SingleUser userId={reaction.user_id} />
                </div>
                {def && (
                  <span className="shrink-0 flex items-center gap-1 text-sm text-primary">
                    <ReactionIcon icon={def.icon} active size={18} /> {def.label}
                  </span>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
