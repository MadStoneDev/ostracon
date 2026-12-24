import Link from "next/link";
import { IconPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { addPartLabel } from "@ostracon/shared/series";

/**
 * "Add part N" (F.39): on your own latest part of a thread (the post page
 * and the thread page), only ever shown to you. Opens Write with the thread
 * picked and the part set.
 */
export default function AddPartButton({ slug, next, className }: { slug: string; next: number; className?: string }) {
  return (
    <Button asChild variant="accent" size="sm" className={className}>
      <Link href={`/post/new?thread=${encodeURIComponent(slug)}&part=${next}`}>
        <IconPlus aria-hidden="true" />
        {addPartLabel(next)}
      </Link>
    </Button>
  );
}
