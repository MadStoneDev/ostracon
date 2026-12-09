import Link from "next/link";
import { redirect } from "next/navigation";
import { IconBookmark, IconArrowLeft } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import { stripHtml, readingTimeMinutes } from "@ostracon/shared/reading";
import { personName } from "@ostracon/shared/display-name";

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
        profiles:user_id ( username, display_name, avatar_url )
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
          className="inline-flex items-center gap-1 min-h-tap text-ui-xs text-pencil hover:text-ink mb-1 transition-colors duration-160 ease-out"
        >
          <IconArrowLeft size={14} stroke={1.5} aria-hidden="true" /> Back to profile
        </Link>
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-card bg-coral-tint text-ink">
            <IconBookmark size={28} stroke={1.5} aria-hidden="true" />
          </div>
          <div>
            <div className="text-label uppercase text-pencil">
              Your library
            </div>
            <h1 className="text-2xl md:text-3xl font-bold leading-tight text-ink">Saved posts</h1>
            <p className="text-ui-xs text-pencil mt-1">
              {items.length} {items.length === 1 ? "post" : "posts"} bookmarked
            </p>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16 rounded-card bg-sand">
          <IconBookmark size={32} stroke={1.5} className="mx-auto text-pencil mb-3" aria-hidden="true" />
          <p className="text-ui text-ink">
            You haven&apos;t saved anything yet. Tap the bookmark icon on any post to keep it here.
          </p>
        </div>
      ) : (
        <ol className="grid gap-2">
          {items.map(({ post, savedAt }) => {
            const preview = stripHtml(post.content).slice(0, 180);
            const mins = readingTimeMinutes(post.content);
            const author = post.profiles?.username
              ? personName(post.profiles.display_name, post.profiles.username)
              : null;
            return (
              <li key={post.id}>
                <Link
                  href={`/post/${post.id}`}
                  className="group grid gap-1 p-4 rounded-card border border-rule bg-sheet text-ink hover:border-rule-strong press-card"
                >
                  <h2 className="font-semibold leading-tight">
                    {post.title || preview.slice(0, 60) || "Untitled"}
                  </h2>
                  {preview && (
                    <p className="text-ui text-pencil line-clamp-2">{preview}</p>
                  )}
                  <div className="mt-1 flex items-center gap-2 text-ui-xs text-pencil">
                    {author && <span>{author}</span>}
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
                        <span className="px-1.5 py-0.5 rounded bg-amber-tint text-amber-ink font-semibold">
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
