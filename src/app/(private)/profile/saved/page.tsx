import Link from "next/link";
import { redirect } from "next/navigation";
import { IconBookmark, IconArrowLeft } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import { stripHtml, readingTimeMinutes } from "@/utils/reading";

export const metadata = {
  title: "Saved | Ostracon",
};

export default async function SavedPostsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { data: saves } = await supabase
    .from("saved_fragments")
    .select(
      `created_at, fragments (
        id, title, content, is_nsfw, published_at, created_at, user_id,
        profiles:user_id ( username, avatar_url )
      )`,
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const items = (saves ?? [])
    .map((row: any) => ({
      savedAt: row.created_at as string,
      post: row.fragments,
    }))
    .filter((x) => x.post && !x.post.is_draft && x.post.published_at);

  return (
    <div className="pb-[70px]">
      <div className="mb-6">
        <Link
          href={`/profile`}
          className="inline-flex items-center gap-1 text-xs opacity-60 hover:opacity-100 mb-3 transition-opacity"
        >
          <IconArrowLeft size={14} /> Back to profile
        </Link>
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-xl bg-primary/10 text-primary">
            <IconBookmark size={28} />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider opacity-50 font-semibold">
              Your library
            </div>
            <h1 className="text-2xl md:text-3xl font-bold leading-tight">Saved posts</h1>
            <p className="text-xs opacity-60 mt-1">
              {items.length} {items.length === 1 ? "post" : "posts"} bookmarked
            </p>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16 rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <IconBookmark size={32} className="mx-auto opacity-30 mb-3" />
          <p className="text-sm opacity-60">
            You haven&apos;t saved anything yet. Tap the bookmark icon on any post to keep it here.
          </p>
        </div>
      ) : (
        <ol className="grid gap-2">
          {items.map(({ post, savedAt }) => {
            const preview = stripHtml(post.content).slice(0, 180);
            const mins = readingTimeMinutes(post.content);
            const author = post.profiles?.username;
            return (
              <li key={post.id}>
                <Link
                  href={`/post/${post.id}`}
                  className="group grid gap-1 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:border-primary/50 hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-all"
                >
                  <h2 className="font-semibold leading-tight">
                    {post.title || preview.slice(0, 60) || "Untitled"}
                  </h2>
                  {preview && (
                    <p className="text-sm opacity-60 line-clamp-2">{preview}</p>
                  )}
                  <div className="mt-1 flex items-center gap-2 text-xs opacity-50">
                    {author && <span>@{author}</span>}
                    {mins > 0 && (
                      <>
                        <span>·</span>
                        <span>{mins} min</span>
                      </>
                    )}
                    <span>·</span>
                    <span>
                      saved {new Date(savedAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                    {post.is_nsfw && (
                      <>
                        <span>·</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                          NSFW
                        </span>
                      </>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
