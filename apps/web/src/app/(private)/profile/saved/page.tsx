import Link from "next/link";
import { redirect } from "next/navigation";
import { IconBookmark, IconArrowLeft } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listSaved } from "@/lib/server/saves";
import { SAVED_COPY, savedCardText, savedCountLabel, savedMeta } from "@ostracon/shared/saved";

const SAVED_PAGE_SIZE = 100;

export const metadata = {
  title: "Saved | Ostracon",
};

export default async function SavedPostsPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth");
  const { cursor } = await searchParams;

  // The same list as the app's Saved screen (GET /api/me/saved).
  const { items, nextCursor } = await listSaved(supabase as unknown as SupabaseClient, user.id, {
    cursor: cursor ?? null,
    limit: SAVED_PAGE_SIZE,
  });

  return (
    <div className="pb-[70px]">
      <div className="mb-6">
        <Link
          href={`/profile`}
          className="inline-flex items-center gap-1 min-h-tap text-ui-xs text-pencil hover:text-ink mb-1 transition-colors duration-160 ease-out"
        >
          <IconArrowLeft size={14} stroke={1.5} aria-hidden="true" /> {SAVED_COPY.back}
        </Link>
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-card bg-coral-tint text-ink">
            <IconBookmark size={28} stroke={1.5} aria-hidden="true" />
          </div>
          <div>
            <div className="text-label uppercase text-pencil">
              {SAVED_COPY.label}
            </div>
            <h1 className="text-2xl md:text-3xl font-bold leading-tight text-ink">{SAVED_COPY.title}</h1>
            <p className="text-ui-xs text-pencil mt-1">
              {nextCursor || cursor ? `${items.length}+ saved` : savedCountLabel(items.length)}
            </p>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16 rounded-card bg-sand">
          <IconBookmark size={32} stroke={1.5} className="mx-auto text-pencil mb-3" aria-hidden="true" />
          <p className="text-ui text-ink">
            {SAVED_COPY.empty}
          </p>
        </div>
      ) : (
        <ol className="grid gap-2">
          {items.map((item) => {
            const card = savedCardText(item);
            return (
              <li key={item.postId}>
                <Link
                  href={`/post/${item.postId}`}
                  className="group grid gap-1 p-4 rounded-card border border-rule bg-sheet text-ink hover:border-rule-strong press-card"
                >
                  <h2 className="font-semibold leading-tight">{card.heading}</h2>
                  {card.preview && (
                    <p className={`text-ui line-clamp-2 ${card.covered ? "text-pencil italic" : "text-pencil"}`}>{card.preview}</p>
                  )}
                  <div className="mt-1 flex items-center gap-2 text-ui-xs text-pencil">
                    <span>{savedMeta(item)}</span>
                    {item.isNsfw && (
                      <>
                        <span>·</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-tint text-amber-ink font-semibold">
                          {SAVED_COPY.nsfw}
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
      {nextCursor && (
        <div className="mt-4">
          <Link
            href={`/profile/saved?cursor=${encodeURIComponent(nextCursor)}`}
            className="inline-flex items-center min-h-tap text-ui font-semibold text-coral-ink underline-offset-2 hover:underline"
          >
            Older saved posts
          </Link>
        </div>
      )}
    </div>
  );
}
