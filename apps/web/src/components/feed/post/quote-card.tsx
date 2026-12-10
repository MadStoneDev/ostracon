import Link from "next/link";
import { personName } from "@ostracon/shared/display-name";
import { QUOTE_UNAVAILABLE } from "@ostracon/shared/post-rules";
import type { QuotedPost } from "@ostracon/shared/feeds";

/**
 * A quote post's original, as a quiet card (Feed.dc.html): the author and
 * the start of the text, opening the original. Behind a content warning or
 * NSFW, only that line shows. If the original was deleted, hidden or is
 * blocked for you: "This post isn't available".
 */
export function QuoteCard({ quote, blurNsfw = true }: { quote: QuotedPost; blurNsfw?: boolean }) {
  if (!quote.available) {
    return (
      <p className="rounded-[14px] border border-rule bg-paper px-3.5 py-3 text-ui text-pencil">
        {QUOTE_UNAVAILABLE}
      </p>
    );
  }
  const name = personName(quote.author.displayName, quote.author.username);
  const covered = quote.contentWarning
    ? `Content warning: ${quote.contentWarning}`
    : quote.isNsfw && blurNsfw
      ? "Marked sensitive"
      : null;
  return (
    <Link
      href={`/post/${quote.id}`}
      aria-label={`Quoted post by ${name}`}
      className="flex flex-col gap-1 rounded-[14px] border border-rule bg-paper px-3.5 py-3 no-underline hover:border-rule-strong"
    >
      <span className="text-ui-xs font-semibold text-ink">{name}</span>
      {covered ? (
        <span className="text-ui text-pencil">{covered}</span>
      ) : (
        <span className="line-clamp-4 font-reading text-[0.9375rem] leading-normal text-ink">
          {quote.title ? <span className="font-medium">{quote.title} </span> : null}
          {quote.excerpt}
        </span>
      )}
    </Link>
  );
}
