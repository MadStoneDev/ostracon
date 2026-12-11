"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";

/**
 * The contents page's back button over the cover (StoryContents.dc.html):
 * back to wherever the reader came from, or to `fallback` (the author's
 * profile) when the story was opened directly.
 */
export default function StoryBackButton({ fallback }: { fallback: string }) {
  const router = useRouter();
  return (
    <Link
      href={fallback}
      aria-label="Back"
      onClick={(e) => {
        if (window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
      className="press absolute left-3 top-3 grid size-11 place-items-center rounded-full bg-sheet/85 text-ink backdrop-blur hover:bg-sheet"
    >
      <IconArrowLeft size={20} aria-hidden="true" />
    </Link>
  );
}
