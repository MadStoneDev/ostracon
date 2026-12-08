import Link from "next/link";
import { NSFW_MIN_AGE } from "@/utils/age";

/** A story hidden only because it's NSFW and the viewer hasn't opted in. */
export default function NsfwStoryNotice() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
      <div className="max-w-md grid gap-4">
        <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-content-center text-xl font-bold">
          {NSFW_MIN_AGE}+
        </div>
        <h1 className="text-2xl font-bold">This story is marked NSFW</h1>
        <p className="text-sm opacity-70">
          NSFW stories are hidden until you choose to see them. You can turn them on in
          Settings on the Ostracon website.
        </p>
        <div className="flex justify-center gap-2 mt-2">
          <Link
            href="/settings"
            className="px-4 py-2 rounded-lg bg-primary text-light text-sm font-semibold hover:opacity-90"
          >
            Open settings
          </Link>
          <Link
            href="/explore"
            className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Back to explore
          </Link>
        </div>
      </div>
    </div>
  );
}
