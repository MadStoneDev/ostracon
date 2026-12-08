"use client";

import "./globals.css";

import { fontVariables } from "@/app/fonts";

/**
 * When even the root layout fails (System): the same quiet page, with its
 * own <html>. Plain elements only: the app's providers aren't running.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-dvh bg-paper font-sans text-ink">
        <main className="mx-auto flex min-h-dvh w-full max-w-[26rem] flex-col justify-center gap-6 px-gutter">
          <div className="flex flex-col gap-2">
            <h1 className="font-reading text-h1 font-medium">Something went wrong</h1>
            <p className="text-ui-lg text-pencil">
              Ostracon couldn&apos;t load. It&apos;s not you: please try again in a moment.
            </p>
            {error.digest && <p className="text-ui-sm text-pencil">Reference: {error.digest}</p>}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex h-[52px] items-center justify-center rounded-pill bg-ink px-6 text-ui-lg font-medium text-paper"
            >
              Try again
            </button>
            {/* A full load on purpose: the app's router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex h-[52px] items-center justify-center rounded-pill border border-rule-strong px-6 text-ui-lg text-ink"
            >
              Go home
            </a>
          </div>
          <p className="text-ui text-pencil">
            Need to talk to someone now? Lifeline <a href="tel:131114" className="font-medium text-ink">13 11 14</a> ·
            Emergency <a href="tel:000" className="font-medium text-ink">000</a>
          </p>
        </main>
      </body>
    </html>
  );
}
