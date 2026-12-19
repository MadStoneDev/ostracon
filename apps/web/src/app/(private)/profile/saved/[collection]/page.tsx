import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { isUuid } from "@/lib/server/api-auth";
import { getCollection } from "@/lib/server/collections";
import { hasPerk } from "@/lib/server/entitlements";
import { listSaved } from "@/lib/server/saves";
import { SavedList } from "@/components/saved/saved-list";
import { CollectionControls, RemoveFromCollection } from "@/components/saved/collection-controls";
import { COLLECTIONS_COPY, collectionCountLabel } from "@ostracon/shared/collections";
import { SAVED_COPY, savedCardText, savedEmptyText } from "@ostracon/shared/saved";

export const metadata = { title: "Collection | Ostracon" };

const PAGE_SIZE = 100;

/** One of your collections. Nobody else can open it (row-level security). */
export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ collection: string }>;
  searchParams: Promise<{ cursor?: string }>;
}) {
  const { collection: id } = await params;
  const { cursor } = await searchParams;
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");
  if (!isUuid(id)) notFound();
  const collection = await getCollection(supabase, user.id, id);
  if (!collection) notFound();

  const [{ items, nextCursor, total }, canEdit] = await Promise.all([
    listSaved(supabase, user.id, { collectionId: id, cursor: cursor ?? null, limit: PAGE_SIZE }),
    hasPerk(user.id, "collections"),
  ]);

  return (
    <div className="flex flex-col gap-4 pb-[70px]">
      <header className="flex flex-col gap-1">
        <Link
          href="/profile/saved"
          className="inline-flex min-h-tap items-center gap-1 self-start text-ui-xs text-pencil hover:text-ink"
        >
          <IconArrowLeft size={14} stroke={1.5} aria-hidden="true" /> {SAVED_COPY.link}
        </Link>
        <h1 className="break-words font-reading text-h1 font-medium">{collection.name}</h1>
        <p className="text-ui-sm text-pencil">{collectionCountLabel(total)}</p>
      </header>
      {canEdit ? (
        <CollectionControls id={id} name={collection.name} />
      ) : (
        <p className="text-ui-sm text-pencil">{COLLECTIONS_COPY.readOnly}</p>
      )}
      <div>
        <SavedList
          items={items}
          empty={total === 0 && !nextCursor ? COLLECTIONS_COPY.empty : savedEmptyText({ total, hasMore: !!nextCursor })}
          olderHref={nextCursor ? `/profile/saved/${id}?cursor=${encodeURIComponent(nextCursor)}` : null}
          action={
            canEdit
              ? (item) => <RemoveFromCollection id={id} postId={item.postId} heading={savedCardText(item).heading} />
              : undefined
          }
        />
      </div>
    </div>
  );
}
