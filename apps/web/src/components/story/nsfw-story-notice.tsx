import Link from "next/link";
import { NSFW_MIN_AGE } from "@ostracon/shared/age";

/** A story hidden only because it's NSFW and the viewer hasn't opted in. */
export default function NsfwStoryNotice() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="grid max-w-md gap-3">
        <div className="mx-auto grid size-12 place-content-center rounded-full bg-ink font-reading text-title font-medium text-paper">
          {NSFW_MIN_AGE}+
        </div>
        <h1 className="font-reading text-h1 font-medium">This story is marked NSFW</h1>
        <p className="text-ui-lg text-pencil">
          NSFW stories are hidden until you choose to see them. You can turn them on in
          Settings on the Ostracon website.
        </p>
        <div className="flex justify-center gap-2 mt-2">
          <Link
            href="/settings"
            className="press inline-flex h-11 items-center rounded-pill bg-ink px-5 text-ui-lg font-medium text-paper hover:bg-ink/90"
          >
            Open settings
          </Link>
          <Link
            href="/explore"
            className="press inline-flex h-11 items-center rounded-pill border border-rule-strong px-5 text-ui-lg font-medium hover:bg-sand"
          >
            Back to your feed
          </Link>
        </div>
      </div>
    </div>
  );
}
