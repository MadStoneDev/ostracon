import Link from "next/link";
import { redirect } from "next/navigation";
import { IconBookmark, IconArrowLeft } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listSaved } from "@/lib/server/saves";
import { listCollections } from "@/lib/server/collections";
import { CollectionsSection } from "@/components/saved/collections-section";
import { SavedList } from "@/components/saved/saved-list";
import { SAVED_COPY, savedCountLabel, savedEmptyText } from "@ostracon/shared/saved";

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
  const client = supabase as unknown as SupabaseClient;
  const [{ items, nextCursor, total }, collections] = await Promise.all([
    listSaved(client, user.id, { cursor: cursor ?? null, limit: SAVED_PAGE_SIZE }),
    listCollections(client, user.id).catch((error) => {
      console.error("[saved] collections:", error);
      return { collections: [], readOnly: true };
    }),
  ]);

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
              {savedCountLabel(total)}
            </p>
          </div>
        </div>
      </div>

      <CollectionsSection initial={collections} />

      <SavedList
        items={items}
        empty={savedEmptyText({ total, hasMore: !!nextCursor })}
        olderHref={nextCursor ? `/profile/saved?cursor=${encodeURIComponent(nextCursor)}` : null}
      />
    </div>
  );
}
