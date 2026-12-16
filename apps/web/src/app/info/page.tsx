import Link from "next/link";
import { LINK_ONLY_NOTE, MEMBERS_ONLY_NOTE, VISIBILITY_OPTIONS } from "@ostracon/shared/post-rules";
import { ABOUT_AGE, ABOUT_GETTING_STARTED, ABOUT_SAFETY, ABOUT_SUMMARY, ABOUT_WAYS } from "@/lib/about";
import { ExamplePosts } from "@/components/system/example-posts";

/** A marketing page: indexed (src/lib/marketing.ts). */
export const metadata = {
  title: "About Ostracon",
  description: "What Ostracon is, who it is for, and how it looks after people.",
  robots: { index: true, follow: true },
};

const h2 = "mb-4 text-xl font-reading font-semibold";

/**
 * About Ostracon (F.31): the landing page's description in the same words
 * (src/lib/about.ts, also in docs/mobile/STORE.md), an everyday post, a vent
 * and a serial story as examples, who can read what, and how to start.
 */
export default function InfoPage() {
  return (
    <main className="relative flex h-full flex-grow flex-col bg-paper text-ink">
      <div className="mt-4 grid max-w-md flex-grow grid-cols-1 items-center px-[25px] lg:max-w-xl">
        <h1 className="mb-4 font-reading text-4xl font-semibold">What is Ostracon?</h1>
        <p className="mb-4 font-reading text-body-lg">{ABOUT_SUMMARY}</p>
        <p className="mb-8 text-pencil">
          {ABOUT_AGE} In ancient Greece an ostracon was a shard of pottery people wrote on: a few words, kept.
        </p>

        <section className="mb-8">
          <h2 className={h2}>What people write</h2>
          <ExamplePosts labelled />
          <p className="mt-3 text-ui-sm text-pencil">Examples, not real posts.</p>
        </section>

        <section className="mb-8">
          <h2 className={h2}>How it works</h2>
          {ABOUT_WAYS.map((way) => (
            <div key={way.label} className="mb-5">
              <h3 className="mb-1 font-reading text-lg font-medium">
                {way.label}: {way.title}
              </h3>
              <p>{way.body}</p>
            </div>
          ))}
        </section>

        <section className="mb-8">
          <h2 className={h2}>Who Can Read Your Posts</h2>
          <p className="mb-4">{MEMBERS_ONLY_NOTE}</p>
          <ul className="mb-4 ml-6 list-disc">
            {VISIBILITY_OPTIONS.map((o) => (
              <li key={o.value} className="mb-2">
                <strong>{o.label}:</strong> {o.detail.toLowerCase()}.
                {o.value === "ghost" && ` ${LINK_ONLY_NOTE}`}
              </li>
            ))}
          </ul>
          <p className="mb-4">
            You can post anonymously when a post is Public or Link only. Only you and our staff can see it&apos;s
            yours.
          </p>
        </section>

        <section className="mb-8">
          <h2 className={h2}>Looked after</h2>
          <ul className="mb-4 ml-6 list-disc">
            {ABOUT_SAFETY.map(([strong, rest]) => (
              <li key={strong} className="mb-2">
                <strong>{strong}</strong> {rest}
              </li>
            ))}
            <li className="mb-2">
              <strong>Real people.</strong> A real person reviews every report.
            </li>
          </ul>
        </section>

        <section className="mb-8">
          <h2 className={h2}>Getting started</h2>
          <ol className="mb-4 ml-6 list-decimal">
            {ABOUT_GETTING_STARTED.map((step) => (
              <li key={step} className="mb-2">
                {step}
              </li>
            ))}
          </ol>
          <div className="mt-6 flex gap-4">
            <Link
              href="/auth"
              className="press inline-flex h-11 items-center justify-center rounded-pill bg-coral px-6 text-ui-lg font-medium text-on-coral transition-colors duration-200 ease-out hover:bg-coral/90"
            >
              Start writing
            </Link>
          </div>
        </section>
      </div>

      <footer className="flex h-fit flex-col items-start justify-center px-[25px] py-3">
        <p className="text-ui-xs text-pencil">© {new Date().getFullYear()} Ostracon. All rights reserved.</p>
        <div className="flex gap-4 text-ui-xs">
          <Link
            href="/privacy-policy"
            className="inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline"
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms-of-service"
            className="inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline"
          >
            Terms of Service
          </Link>
        </div>
      </footer>
    </main>
  );
}
