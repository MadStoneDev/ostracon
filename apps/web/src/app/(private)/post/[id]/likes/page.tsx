import React from "react";
import SingleUser from "@/components/feed/single-user";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import Link from "next/link";
import { IconArrowLeft } from "@tabler/icons-react";
import { REACTION_KEYS, reactionByKey } from "@ostracon/shared/reactions";

// Define interface for the params
interface PageParams {
  id: string;
}

/** Who reacted, and with what. */
async function getReactions(postId: string) {
  const supabase = await createClient();

  const { data: post } = await supabase.from("fragments").select("id").eq("id", postId).maybeSingle();
  if (!post) return null;

  // The table is closed to clients (migration 032): read with the service
  // role, after the check above that the viewer can see the post.
  const { data, error } = await createAdminClient()
    .from("fragment_reactions")
    .select("user_id, reaction_key")
    .eq("fragment_id", postId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching reactions:", error);
    return { reactions: [] };
  }

  return { reactions: (data || []) as { user_id: string; reaction_key: string }[] };
}

/** Each reaction used, most used first (ties in picker order). */
function usedReactions(reactions: { reaction_key: string }[]) {
  const counts = new Map<string, number>();
  for (const r of reactions) counts.set(r.reaction_key, (counts.get(r.reaction_key) ?? 0) + 1);
  return [...counts]
    .filter(([key]) => reactionByKey(key))
    .sort((a, b) => b[1] - a[1] || REACTION_KEYS.indexOf(a[0]) - REACTION_KEYS.indexOf(b[0]))
    .map(([key, n]) => ({ def: reactionByKey(key)!, n }));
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
      <section className={`pb-4 border-b border-rule`}>
        <h1 className={`text-xl font-bold text-ink`}>Reactions</h1>
        <Link
          href={`/post/${postId}`}
          className={`mt-1 inline-flex items-center gap-1 min-h-tap text-pencil hover:text-coral-ink text-ui transition-colors duration-160 ease-out`}
        >
          <IconArrowLeft size={18} strokeWidth={1.5} aria-hidden="true" /> Back to Post
        </Link>
        {result && reactions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3 text-ui">
            {usedReactions(reactions).map(({ def, n }) => (
              <span key={def.key} className="flex items-center gap-1 text-pencil" aria-label={`${def.label}, ${n}`}>
                <span aria-hidden="true">{def.emoji}</span> {n}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className={`pb-[70px]`}>
        {reactions.length === 0 ? (
          <div className="py-8 text-center text-pencil">No reactions yet</div>
        ) : (
          reactions.map((reaction) => {
            const def = reactionByKey(reaction.reaction_key);
            return (
              <div
                key={`reaction-${reaction.user_id}`}
                className={`py-4 flex items-center gap-3 border-b border-rule`}
              >
                <div className="flex-grow min-w-0">
                  <SingleUser userId={reaction.user_id} />
                </div>
                {def && (
                  <span className="shrink-0 flex items-center gap-1 text-ui text-coral-ink">
                    <span aria-hidden="true">{def.emoji}</span> {def.label}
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
