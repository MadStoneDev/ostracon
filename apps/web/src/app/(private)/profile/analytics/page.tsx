import Link from "next/link";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { hasPerk } from "@/lib/server/entitlements";
import { getStoryStats } from "@/lib/server/story-stats";
import { listUserStories } from "@/lib/server/stories";
import { PLUS_COMING_SOON } from "@/lib/plus";
import { cn } from "@/lib/utils";
import { STORY_STATS_COPY, chapterBar, completionLabel, statLabel } from "@ostracon/shared/story-stats";
import { chapterTitle } from "@ostracon/shared/story-rules";

export const metadata = {
  title: "Story stats | Ostracon",
};

/**
 * Story stats (Ostracon+, PlusStories.dc.html): readers per chapter, follows
 * and completion for one of your stories. Only ever yours, and never a
 * number under 5 (the database doesn't give one). Other posts have no stats.
 */
export default async function StoryStatsPage({ searchParams }: { searchParams: Promise<{ story?: string | string[] }> }) {
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const heading = <h1 className="hidden font-reading text-h1 font-medium lg:block">{STORY_STATS_COPY.title}</h1>;
  // Checked before anything is read. Nothing sells it yet: a neutral line.
  if (!(await hasPerk(user.id, "stats"))) {
    return (
      <div className="flex flex-col gap-2 pb-[100px]">
        {heading}
        <p className="text-pencil">{PLUS_COMING_SOON}</p>
      </div>
    );
  }

  const { story: asked } = await searchParams;
  const stories = (await listUserStories(supabase, user.id)).filter((s) => s.chapterCount > 0);
  const story = stories.find((s) => s.id === asked) ?? stories[0];
  const result = story ? await getStoryStats(user.id, story.id) : null;

  return (
    <div className="flex flex-col gap-5 pb-[100px]">
      <header className="flex flex-col gap-1">
        {heading}
        <p className="text-ui text-pencil">
          {STORY_STATS_COPY.private} {STORY_STATS_COPY.small}
        </p>
      </header>

      {!story && <p className="rounded-card bg-sand px-6 py-12 text-center text-ui">{STORY_STATS_COPY.noStories}</p>}

      {stories.length > 1 && (
        <nav aria-label="Your stories" className="flex flex-wrap gap-2">
          {stories.map((s) => (
            <Link
              key={s.id}
              href={`/profile/analytics?story=${s.id}`}
              aria-current={s.id === story.id ? "page" : undefined}
              className={cn(
                "press inline-flex min-h-tap max-w-full items-center rounded-pill px-4 text-ui font-medium",
                s.id === story.id ? "bg-ink text-paper" : "bg-sand text-ink hover:bg-ink/10",
              )}
            >
              <span className="truncate">{s.title}</span>
            </Link>
          ))}
        </nav>
      )}

      {story && result && (
        <section aria-labelledby="story-heading" className="flex flex-col gap-4">
          <h2 id="story-heading" className="break-words font-reading text-title font-medium">
            <Link href={`/story/${story.id}`} className="hover:text-coral-ink">
              {story.title}
            </Link>
          </h2>
          {!result.success ? (
            <p role="alert" className="text-ui text-destructive">
              {result.error}
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-1 gap-2 xs:grid-cols-3">
                {[
                  [STORY_STATS_COPY.readers, statLabel(result.stats.readers)],
                  [STORY_STATS_COPY.followers, statLabel(result.stats.followers)],
                  [STORY_STATS_COPY.completion, completionLabel(result.stats)],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse justify-end gap-1 rounded-card border border-rule bg-sheet p-4">
                    <dt className="text-ui-sm text-pencil">{label}</dt>
                    <dd className="font-reading text-title font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex flex-col gap-3 rounded-card border border-rule bg-sheet p-4">
                <h3 className="text-ui font-semibold">{STORY_STATS_COPY.chapters}</h3>
                <ol className="flex flex-col gap-3">
                  {result.stats.chapters.map((c) => (
                    <li key={c.id} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-ui">
                        <span className="min-w-0 truncate">
                          {c.number}. {chapterTitle(c.title, c.number)}
                        </span>
                        <span className="shrink-0 tabular-nums text-pencil">{statLabel(c.readers)}</span>
                      </div>
                      <div aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-sand">
                        <div className="h-full rounded-pill bg-coral" style={{ width: `${chapterBar(result.stats, c.readers)}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
