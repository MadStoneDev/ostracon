import Link from "next/link";
import { IconBookmark } from "@tabler/icons-react";
import { SAVED_COPY, savedCardText, savedMeta, type SavedItem } from "@ostracon/shared/saved";

/** Saved posts as cards (Saved, and one collection), with the way to older ones. */
export function SavedList({
  items,
  empty,
  olderHref,
  action,
}: {
  items: SavedItem[];
  /** What to say when there are none on this page. */
  empty: string;
  olderHref: string | null;
  /** A control at the end of each card (Remove from collection). */
  action?: (item: SavedItem) => React.ReactNode;
}) {
  return (
    <>
      {items.length === 0 ? (
        <div className="rounded-card bg-sand px-6 py-16 text-center">
          <IconBookmark size={32} stroke={1.5} className="mx-auto mb-3 text-pencil" aria-hidden="true" />
          <p className="text-ui text-ink">{empty}</p>
        </div>
      ) : (
        <ol className="grid gap-2">
          {items.map((item) => {
            const card = savedCardText(item);
            return (
              <li key={item.postId} className="flex items-start rounded-card border border-rule bg-sheet text-ink hover:border-rule-strong">
                <Link href={`/post/${item.postId}`} className="press-card grid min-w-0 flex-1 gap-1 rounded-card p-4">
                  <h2 className="font-semibold leading-tight">{card.heading}</h2>
                  {card.preview && (
                    <p className={`line-clamp-2 text-ui text-pencil ${card.covered ? "italic" : ""}`}>{card.preview}</p>
                  )}
                  <div className="mt-1 flex items-center gap-2 text-ui-xs text-pencil">
                    <span>{savedMeta(item)}</span>
                    {item.isNsfw && (
                      <>
                        <span>·</span>
                        <span className="rounded bg-amber-tint px-1.5 py-0.5 font-semibold text-amber-ink">
                          {SAVED_COPY.nsfw}
                        </span>
                      </>
                    )}
                  </div>
                </Link>
                {action?.(item)}
              </li>
            );
          })}
        </ol>
      )}
      {olderHref && (
        <div className="mt-4">
          <Link
            href={olderHref}
            className="inline-flex min-h-tap items-center text-ui font-semibold text-coral-ink underline-offset-2 hover:underline"
          >
            {SAVED_COPY.older}
          </Link>
        </div>
      )}
    </>
  );
}
